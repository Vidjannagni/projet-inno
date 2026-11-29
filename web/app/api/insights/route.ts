import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { buildInsightsPrompt, InsightsSchema } from "@/lib/ai/pipeline";
import { completeJson } from "@/lib/ai/llm";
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
export const maxDuration = 60;

type InsightsResult = {
  summary: string;
  top_objections: string[];
  needs: string[];
  competitors_cited: string[];
  sentiment_trend: string;
};

type InsightFeedbackRow = {
  raw_text_anonymized: string;
  product: { brand: string } | { brand: string }[] | null;
  sentiment: "positif" | "mitigé" | "négatif" | null;
  competitor_mentioned: string | null;
  objection_or_need: string | null;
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
    segment?: unknown;
    territory?: unknown;
    manager?: unknown;
    msr?: unknown;
    doctor?: unknown;
    specialty?: unknown;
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
    (payload.category !== undefined && typeof payload.category !== "string") ||
    (payload.segment !== undefined && typeof payload.segment !== "string") ||
    (payload.territory !== undefined && typeof payload.territory !== "string") ||
    (payload.manager !== undefined && typeof payload.manager !== "string") ||
    (payload.msr !== undefined && typeof payload.msr !== "string") ||
    (payload.doctor !== undefined && typeof payload.doctor !== "string") ||
    (payload.specialty !== undefined && typeof payload.specialty !== "string")
  ) {
    return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
  }
  const from = typeof payload.from === "string" ? payload.from : "";
  const to = typeof payload.to === "string" ? payload.to : "";
  const productId = typeof payload.product === "string" ? payload.product : "";
  const region = typeof payload.region === "string" ? payload.region.trim() : "";
  const category = typeof payload.category === "string" ? payload.category : "";
  const segmentId = typeof payload.segment === "string" ? payload.segment : "";
  const requestedTerritory = typeof payload.territory === "string" ? payload.territory : "";
  const requestedManager = typeof payload.manager === "string" ? payload.manager : "";
  const msrId = typeof payload.msr === "string" ? payload.msr : "";
  const doctorId = typeof payload.doctor === "string" ? payload.doctor : "";
  const specialty = typeof payload.specialty === "string" ? payload.specialty.trim() : "";
  if (
    !isDate(from) ||
    !isDate(to) ||
    from > to ||
    (productId !== "" && !UUID_PATTERN.test(productId)) ||
    (segmentId !== "" && !UUID_PATTERN.test(segmentId)) ||
    (requestedTerritory !== "" && !UUID_PATTERN.test(requestedTerritory)) ||
    (requestedManager !== "" && !UUID_PATTERN.test(requestedManager)) ||
    (msrId !== "" && !UUID_PATTERN.test(msrId)) ||
    (doctorId !== "" && !UUID_PATTERN.test(doctorId)) ||
    specialty.length > 120 ||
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
    .select("role, territory_id")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (!["manager", "marketing", "admin"].includes(profile.role)) {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }
  const territoryId = profile.role === "manager"
    ? profile.territory_id ?? ""
    : requestedTerritory;
  const managerId = profile.role === "manager" ? user.id : requestedManager;

  let doctorIds: string[] | null = null;
  if (doctorId || specialty) {
    let doctorQuery = supabase.from("doctors").select("id");
    if (doctorId) doctorQuery = doctorQuery.eq("id", doctorId);
    if (specialty) doctorQuery = doctorQuery.eq("specialty", specialty);
    if (territoryId) doctorQuery = doctorQuery.eq("territory_id", territoryId);
    const { data: selectedDoctors, error: doctorsError } = await doctorQuery;
    if (doctorsError) {
      console.error("Chargement des médecins pour la synthèse impossible.", doctorsError);
      return NextResponse.json({ error: fr.errors.insights }, { status: 500 });
    }
    doctorIds = (selectedDoctors ?? []).map((doctor) => doctor.id);
  }

  let productName: string | null = null;
  if (productId) {
    const { data: product, error } = await supabase
      .from("products")
      .select("brand")
      .eq("id", productId)
      .single();
    if (error || !product) {
      return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
    }
    productName = product.brand;
  }

  let segmentName: string | null = null;
  if (segmentId) {
    const { data: segment, error } = await supabase
      .from("therapeutic_segments")
      .select("name")
      .eq("id", segmentId)
      .single();
    if (error || !segment) {
      return NextResponse.json({ error: fr.errors.insightsInput }, { status: 400 });
    }
    segmentName = segment.name;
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
    .select(`raw_text_anonymized,product:products(brand),sentiment,competitor_mentioned,objection_or_need,${categorySelect}`)
    .eq("processing_status", "completed")
    .gte("created_at", `${from}T00:00:00.000Z`)
    .lt("created_at", endExclusive.toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_FEEDBACKS + 1);
  if (productId) feedbackQuery = feedbackQuery.eq("product_id", productId);
  if (segmentId) feedbackQuery = feedbackQuery.eq("segment_id", segmentId);
  if (region) feedbackQuery = feedbackQuery.eq("region", region);
  if (territoryId) feedbackQuery = feedbackQuery.eq("territory_id", territoryId);
  if (managerId) feedbackQuery = feedbackQuery.eq("manager_id", managerId);
  if (msrId) feedbackQuery = feedbackQuery.eq("msr_id", msrId);
  if (doctorIds !== null) {
    feedbackQuery = doctorIds.length
      ? feedbackQuery.in("doctor_id", doctorIds)
      : feedbackQuery.eq("doctor_id", "00000000-0000-4000-8000-000000000000");
  }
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
  let result: InsightsResult;
  try {
    result = await completeJson(
      buildInsightsPrompt({
        periodStart: from,
        periodEnd: to,
        segment: segmentName,
        product: productName,
        region: region || null,
        feedbacks: selectedFeedbacks.map((feedback) => {
          const relation = Array.isArray(feedback.product)
            ? feedback.product[0]
            : feedback.product;
          return {
            text: feedback.raw_text_anonymized,
            sentiment: feedback.sentiment,
            competitor_mentioned: feedback.competitor_mentioned,
            objection_or_need: feedback.objection_or_need,
            categories: feedback.feedback_categories
              .map((edge) => edge.categories?.slug)
              .filter((slug): slug is string => slug !== undefined),
            product: relation?.brand ?? null,
          };
        }),
      }),
      InsightsSchema,
    );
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
      segment_id: segmentId || null,
      category_id: categoryId,
      region: region || null,
      territory_id: territoryId || null,
      manager_id: managerId || null,
      msr_id: msrId || null,
      doctor_id: doctorId || null,
      doctor_specialty: specialty || null,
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
