import { redirect } from "next/navigation";
import Link from "next/link";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import type {
  DashboardCategory,
  DashboardFeedback,
  DashboardProduct,
  DashboardSegment,
  FeedbackRow,
} from "@/lib/dashboard";
import { DashboardCharts } from "./dashboard-charts";
import { FeedbackTable } from "./feedback-table";
import {
  InsightsPanel,
  type InsightsSummary,
} from "./insights-panel";

type SearchParams = Record<string, string | string[] | undefined>;

const FEEDBACK_SELECT = `
  id, created_at, region, product_id, segment_id, product_label_ai, doctor_specialty,
  objection_or_need, competitor_mentioned, sentiment, needs_review, confidence,
  adverse_event, adverse_event_excerpt, review_reasons,
  feedback_categories(categories(slug, label_fr))
`;

type ProductQueryRow = Omit<DashboardProduct, "segment_name"> & {
  therapeutic_segments: { name: string } | { name: string }[] | null;
};

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    redirect("/login");
  }
  if (!["manager", "marketing", "admin"].includes(profile.role)) redirect("/");

  const params = await searchParams;
  const dateNow = new Date();
  const today = dateNow.toISOString().slice(0, 10);
  const defaultFrom = new Date(dateNow);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 29);
  const defaultFromDate = defaultFrom.toISOString().slice(0, 10);
  const from = validDate(first(params.from)) ? first(params.from)! : defaultFromDate;
  const to = validDate(first(params.to)) ? first(params.to)! : today;
  const productFilter = first(params.product) ?? "";
  const segmentFilter = validUuid(first(params.segment)) ? first(params.segment)! : "";
  const regionFilter = first(params.region) ?? "";
  const categoryFilter = first(params.category) ?? "";

  const [
    { data: productData, error: productsError },
    { data: segmentData, error: segmentsError },
    { data: categoryData, error: categoriesError },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, brand, segment_id, form_hint, presentations, therapeutic_segments(name)")
      .eq("active", true)
      .order("brand"),
    supabase.from("therapeutic_segments").select("id, name, active").order("name"),
    supabase.from("categories").select("id, slug, label_fr").eq("active", true).order("label_fr"),
  ]);
  if (productsError) throw new Error(fr.errors.connectionError);
  if (segmentsError) throw new Error(fr.errors.connectionError);
  if (categoriesError) throw new Error(fr.errors.connectionError);

  const endExclusive = new Date(`${to}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  let feedbackQuery = supabase
    .from("feedbacks")
    .select(FEEDBACK_SELECT)
    .eq("processing_status", "completed")
    .gte("created_at", `${from}T00:00:00.000Z`)
    .lt("created_at", endExclusive.toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);
  if (productFilter) feedbackQuery = feedbackQuery.eq("product_id", productFilter);
  if (segmentFilter) feedbackQuery = feedbackQuery.eq("segment_id", segmentFilter);
  if (regionFilter) feedbackQuery = feedbackQuery.eq("region", regionFilter);
  const { data: feedbackData, error: feedbackError } = await feedbackQuery;
  if (feedbackError) {
    console.error("Chargement des retours du tableau de bord impossible.", feedbackError);
    throw new Error(fr.errors.connectionError);
  }

  const segments = (segmentData ?? []) as DashboardSegment[];
  const segmentNameById = new Map(segments.map((segment) => [segment.id, segment.name]));
  const allRows = ((feedbackData ?? []) as unknown as DashboardFeedback[]).map(
    ({ feedback_categories, ...feedback }): FeedbackRow => ({
      ...feedback,
      segment_name: feedback.segment_id
        ? segmentNameById.get(feedback.segment_id) ?? null
        : null,
      categories: feedback_categories
        .map((edge) => edge.categories)
        .filter((category): category is DashboardCategory => category !== null),
    }),
  );
  const rows = categoryFilter
    ? allRows.filter((feedback) =>
        feedback.categories.some((category) => category.slug === categoryFilter),
      )
    : allRows;
  const products = ((productData ?? []) as ProductQueryRow[]).map((product) => {
    const relation = Array.isArray(product.therapeutic_segments)
      ? product.therapeutic_segments[0]
      : product.therapeutic_segments;
    return {
      ...product,
      segment_name: relation?.name ?? null,
    };
  });
  const categories = (categoryData ?? []) as (DashboardCategory & { id: string })[];
  const regions = [
    ...new Set(
      allRows
        .map((feedback) => feedback.region)
        .filter((region): region is string => region !== null),
    ),
  ].sort();
  const sentimentCounts = {
    positif: rows.filter((feedback) => feedback.sentiment === "positif").length,
    mitigé: rows.filter((feedback) => feedback.sentiment === "mitigé").length,
    négatif: rows.filter((feedback) => feedback.sentiment === "négatif").length,
  };
  const reviewCount = rows.filter((feedback) => feedback.needs_review).length;
  const percentage = (count: number) =>
    rows.length > 0 ? Math.round((count / rows.length) * 100) : 0;

  const categoryCounts = countCategories(rows, categories);
  const productCounts = countProducts(rows);
  const segmentCounts = countSegments(rows, segments);
  const sentimentTrend = countSentimentByDay(rows);
  const selectedCategory = categories.find((category) => category.slug === categoryFilter);
  let latestInsight: { text: string; created_at: string } | null = null;
  if (!categoryFilter || selectedCategory) {
    let insightQuery = supabase
      .from("insight_summaries")
      .select("text, created_at")
      .eq("period_start", from)
      .eq("period_end", to)
      .order("created_at", { ascending: false })
      .limit(1);
    insightQuery = productFilter
      ? insightQuery.eq("product_id", productFilter)
      : insightQuery.is("product_id", null);
    insightQuery = regionFilter
      ? insightQuery.eq("region", regionFilter)
      : insightQuery.is("region", null);
    insightQuery = segmentFilter
      ? insightQuery.eq("segment_id", segmentFilter)
      : insightQuery.is("segment_id", null);
    insightQuery = selectedCategory
      ? insightQuery.eq("category_id", selectedCategory.id)
      : insightQuery.is("category_id", null);
    const { data: insightData, error: insightError } = await insightQuery.maybeSingle();
    if (insightError) {
      console.error("Chargement de la synthèse impossible.", insightError);
      throw new Error(fr.errors.insights);
    }
    latestInsight = insightData;
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-7">
        <p className="text-sm font-semibold text-teal-800">{fr.app.name}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {fr.app.dashboardTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{fr.app.dashboardSubtitle}</p>
        {profile.role === "admin" && (
          <nav className="mt-3 flex gap-4 text-sm font-medium text-teal-800">
            <Link href="/admin">{fr.app.adminLink}</Link>
            <Link href="/alerts">{fr.app.alertsLink}</Link>
          </nav>
        )}
      </header>

      <form
        action="/dashboard"
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-7"
      >
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterProduct}
          <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" name="product" defaultValue={productFilter}>
            <option value="">{fr.app.filterAll}</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.brand}{product.segment_name ? ` — ${product.segment_name}` : ""}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
            {fr.app.filterSegment}
            <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" name="segment" defaultValue={segmentFilter}>
              <option value="">{fr.app.filterAll}</option>
              {segments.map((segment) => (
                <option key={segment.id} value={segment.id}>
                  {segment.name}{segment.active ? "" : ` (${fr.app.segmentInactive})`}
                </option>
              ))}
            </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterRegion}
          <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" name="region" defaultValue={regionFilter}>
            <option value="">{fr.app.filterAll}</option>
            {regions.map((region) => (
              <option key={region} value={region}>{region}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterCategory}
          <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" name="category" defaultValue={categoryFilter}>
            <option value="">{fr.app.filterAll}</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>{category.label_fr}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterFrom}
          <input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" type="date" name="from" defaultValue={from} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterTo}
          <input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" type="date" name="to" defaultValue={to} />
        </label>
        <button className="min-h-11 self-end rounded-lg bg-slate-900 px-4 font-semibold text-white hover:bg-slate-800" type="submit">
          {fr.app.filterApply}
        </button>
      </form>

      <section aria-label={fr.app.dashboardTitle} className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label={fr.app.kpiFeedbacks} value={rows.length.toLocaleString("fr-FR")} />
        <Kpi label={fr.app.kpiPositive} value={`${percentage(sentimentCounts.positif)} %`} />
        <Kpi label={fr.app.kpiMixed} value={`${percentage(sentimentCounts.mitigé)} %`} />
        <Kpi label={fr.app.kpiNegative} value={`${percentage(sentimentCounts.négatif)} %`} />
        <Kpi label={fr.app.kpiNeedsReview} value={`${percentage(reviewCount)} %`} detail={`${reviewCount} ${fr.app.reviewPercent}`} />
      </section>

      <DashboardCharts
        categories={categoryCounts}
        products={productCounts}
        segments={segmentCounts}
        sentiment={sentimentTrend}
      />
      <InsightsPanel
        category={categoryFilter}
        from={from}
        initialCreatedAt={latestInsight?.created_at ?? null}
        initialSummary={latestInsight ? parseInsight(latestInsight.text) : null}
        key={`${from}:${to}:${productFilter}:${segmentFilter}:${regionFilter}:${categoryFilter}`}
        product={productFilter}
        region={regionFilter}
        segment={segmentFilter}
        to={to}
      />
      <FeedbackTable
        canCorrect={profile.role === "marketing" || profile.role === "admin"}
        categories={categories}
        feedbacks={rows}
        products={products}
      />
      <p className="mt-4 text-xs text-slate-500">{fr.app.feedbackLimit}</p>
    </main>
  );
}

function parseInsight(value: string): InsightsSummary | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.summary !== "string" ||
      typeof candidate.sentiment_trend !== "string" ||
      !isStringArray(candidate.top_objections) ||
      !isStringArray(candidate.needs) ||
      !isStringArray(candidate.competitors_cited)
    ) {
      return null;
    }
    return candidate as InsightsSummary;
  } catch (error) {
    console.error("Synthèse enregistrée dans un format inattendu.", error);
    return null;
  }
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function Kpi({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </article>
  );
}

function countCategories(rows: FeedbackRow[], categories: DashboardCategory[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const category of row.categories) {
      counts.set(category.slug, (counts.get(category.slug) ?? 0) + 1);
    }
  }
  return categories.map((category) => ({
    name: category.label_fr,
    count: counts.get(category.slug) ?? 0,
  }));
}

function countProducts(rows: FeedbackRow[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const name = row.product_label_ai ?? fr.app.unidentifiedProduct;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

function countSegments(rows: FeedbackRow[], segments: DashboardSegment[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.segment_id) {
      counts.set(row.segment_id, (counts.get(row.segment_id) ?? 0) + 1);
    }
  }
  return segments.map((segment) => ({
    name: segment.name,
    count: counts.get(segment.id) ?? 0,
  }));
}

function countSentimentByDay(rows: FeedbackRow[]) {
  const counts = new Map<string, { positif: number; mitigé: number; négatif: number }>();
  for (const row of rows) {
    const day = row.created_at.slice(0, 10);
    const value = counts.get(day) ?? { positif: 0, mitigé: 0, négatif: 0 };
    if (row.sentiment) value[row.sentiment] += 1;
    counts.set(day, value);
  }
  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, value]) => ({ date, ...value }));
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function validDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(value);
}

function validUuid(value: string | undefined): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}
