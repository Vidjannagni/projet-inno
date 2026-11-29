import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

const CATEGORY_SLUGS = [
  "prix",
  "efficacite",
  "tolerance_securite",
  "concurrence",
  "demande_information",
  "disponibilite_logistique",
  "autre",
] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FEEDBACKS = 100;

type InsightsResult = {
  summary: string;
  top_objections: string[];
  needs: string[];
  competitors_cited: string[];
  sentiment_trend: string;
};

type InsightFeedbackRow = {
  raw_text_anonymized: string;
  product: { name: string } | null;
  sentiment: "positif" | "mitigé" | "négatif" | null;
  competitor_mentioned: string | null;
  feedback_categories: {
    categories: { slug: string } | null;
  }[];
};

export async function POST(request: Request) {
  let payload: {
    from?: unknown;
    to?: unknown;
    product?: unknown;
    region?: unknown;
    category?: unknown;
  };
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
    }
    payload = body as typeof payload;
  } catch {
    return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
  }

  if (
    (payload.product !== undefined && typeof payload.product !== "string") ||
    (payload.region !== undefined && typeof payload.region !== "string") ||
    (payload.category !== undefined && typeof payload.category !== "string")
  ) {
    return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
  }
  const from = typeof payload.from === "string" ? payload.from : "";
  const to = typeof payload.to === "string" ? payload.to : "";
  const productId = typeof payload.product === "string" ? payload.product : "";
  const region = typeof payload.region === "string" ? payload.region.trim() : "";
  const category = typeof payload.category === "string" ? payload.category : "";
  if (
    !isDate(from) ||
    !isDate(to) ||
    from > to ||
    (productId !== "" && !UUID_PATTERN.test(productId)) ||
    (region.length > 120) ||
    (category !== "" && !CATEGORY_SLUGS.includes(category as (typeof CATEGORY_SLUGS)[number]))
  ) {
    return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (!["manager", "marketing", "admin"].includes(profile.role)) {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  let productName: string | null = null;
  if (productId) {
    const { data: product, error } = await supabase
      .from("products")
      .select("name")
      .eq("id", productId)
      .single();
    if (error || !product) {
      return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
    }
    productName = product.name;
  }

  let categoryId: string | null = null;
  if (category) {
    const { data: selectedCategory, error } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", category)
      .single();
    if (error || !selectedCategory) {
      return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
    }
    categoryId = selectedCategory.id;
  }

  const endExclusive = new Date(`${to}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const categorySelect = category
    ? "feedback_categories!inner(categories!inner(slug))"
    : "feedback_categories(categories(slug))";
  let feedbackQuery = supabase
    .from("feedbacks")
    .select(`raw_text_anonymized,product:products(name),sentiment,competitor_mentioned,${categorySelect}`)
    .eq("processing_status", "completed")
    .gte("created_at", `${from}T00:00:00.000Z`)
    .lt("created_at", endExclusive.toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_FEEDBACKS + 1);
  if (productId) feedbackQuery = feedbackQuery.eq("product_id", productId);
  if (region) feedbackQuery = feedbackQuery.eq("region", region);
  if (category) {
    feedbackQuery = feedbackQuery.eq("feedback_categories.categories.slug", category);
  }
  const { data: feedbackData, error: feedbackError } = await feedbackQuery;
  if (feedbackError) {
    console.error("Chargement des retours pour la synthèse impossible.", feedbackError);
    return NextResponse.json({ error: fr.errors.insights }, { status: 500 });
  }

  const feedbacks = (feedbackData ?? []) as unknown as InsightFeedbackRow[];
  if (feedbacks.length === 0) {
    return NextResponse.json({ error: fr.errors.insightsEmpty }, { status: 422 });
  }
  const truncated = feedbacks.length > MAX_FEEDBACKS;
  const selectedFeedbacks = feedbacks.slice(0, MAX_FEEDBACKS);
  const serviceUrl = process.env.AI_SERVICE_URL;
  if (!serviceUrl) {
    console.error("AI_SERVICE_URL doit être défini.");
    return NextResponse.json({ error: fr.errors.insights }, { status: 500 });
  }

  let result: InsightsResult;
  try {
    const aiResponse = await fetch(`${serviceUrl.replace(/\/$/, "")}/insights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        period_start: from,
        period_end: to,
        product: productName,
        region: region || null,
        feedbacks: selectedFeedbacks.map((feedback) => ({
          text: feedback.raw_text_anonymized,
          product: feedback.product?.name ?? null,
          sentiment: feedback.sentiment,
          competitor_mentioned: feedback.competitor_mentioned,
          categories: feedback.feedback_categories
            .map((edge) => edge.categories?.slug)
            .filter((slug): slug is string => slug !== undefined),
        })),
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!aiResponse.ok) {
      throw new Error(`Le service IA a répondu avec le statut ${aiResponse.status}.`);
    }
    result = parseInsights(await aiResponse.json());
  } catch (error) {
    console.error("Génération de la synthèse impossible.", error);
    return NextResponse.json({ error: fr.errors.insights }, { status: 502 });
  }

  const { data: saved, error: saveError } = await supabase
    .from("insight_summaries")
    .insert({
      period_start: from,
      period_end: to,
      product_id: productId || null,
      category_id: categoryId,
      region: region || null,
      text: JSON.stringify(result),
      created_by: user.id,
    })
    .select("id,created_at")
    .single();
  if (saveError || !saved) {
    console.error("Enregistrement de la synthèse impossible.", saveError);
    return NextResponse.json({ error: fr.errors.insights }, { status: 500 });
  }

  return NextResponse.json({
    summary: result,
    createdAt: saved.created_at,
    includedCount: selectedFeedbacks.length,
    truncated,
  });
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
}

function parseInsights(value: unknown): InsightsResult {
  if (!value || typeof value !== "object") throw new Error("Synthèse IA invalide.");
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.summary !== "string" ||
    typeof candidate.sentiment_trend !== "string" ||
    !isStringArray(candidate.top_objections) ||
    !isStringArray(candidate.needs) ||
    !isStringArray(candidate.competitors_cited)
  ) {
    throw new Error("Synthèse IA invalide.");
  }
  return candidate as InsightsResult;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
