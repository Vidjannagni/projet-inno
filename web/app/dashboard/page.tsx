import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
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
import { CrmWidgets } from "./crm-widgets";

type SearchParams = Record<string, string | string[] | undefined>;

const FEEDBACK_SELECT = `
  id, created_at, region, msr_id, doctor_id, territory_id, manager_id,
  product_id, segment_id, product_label_ai, doctor_specialty,
  objection_or_need, competitor_mentioned, sentiment, needs_review, confidence,
  adverse_event, adverse_event_excerpt, review_reasons,
  doctor:doctors(full_name, specialty, city),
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
    .select("role, territory_id")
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
  const territoryFilter = profile.role === "manager"
    ? profile.territory_id ?? ""
    : validUuid(first(params.territory)) ? first(params.territory)! : "";
  const managerFilter = profile.role === "manager"
    ? user.id
    : validUuid(first(params.manager)) ? first(params.manager)! : "";
  const msrFilter = validUuid(first(params.msr)) ? first(params.msr)! : "";
  const specialtyFilter = first(params.specialty) ?? "";
  const doctorFilter = validUuid(first(params.doctor)) ? first(params.doctor)! : "";

  const [
    { data: productData, error: productsError },
    { data: segmentData, error: segmentsError },
    { data: categoryData, error: categoriesError },
    { data: territoryData, error: territoriesError },
    { data: profileData, error: profilesError },
    { data: doctorData, error: doctorsError },
    { data: portfolioData, error: portfoliosError },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, brand, segment_id, form_hint, presentations, therapeutic_segments(name)")
      .eq("active", true)
      .order("brand"),
    supabase.from("therapeutic_segments").select("id, name, active").order("name"),
    supabase.from("categories").select("id, slug, label_fr").eq("active", true).order("label_fr"),
    supabase.from("territories").select("id, name").order("name"),
    supabase.from("profiles").select("id, full_name, role, manager_id, territory_id").in("role", ["manager", "msr"]).order("full_name"),
    supabase.from("doctors").select("id, full_name, specialty, city, territory_id, is_active").order("full_name"),
    supabase.from("msr_doctors").select("msr_id, doctor_id"),
  ]);
  if (productsError) throw new Error(fr.errors.connectionError);
  if (segmentsError) throw new Error(fr.errors.connectionError);
  if (categoriesError) throw new Error(fr.errors.connectionError);
  if (territoriesError || profilesError || doctorsError || portfoliosError) {
    console.error("Chargement des dimensions CRM impossible.", territoriesError ?? profilesError ?? doctorsError ?? portfoliosError);
    throw new Error(fr.errors.connectionError);
  }

  const territories = (territoryData ?? []) as { id: string; name: string }[];
  const orgProfiles = (profileData ?? []) as {
    id: string;
    full_name: string;
    role: string;
    manager_id: string | null;
    territory_id: string | null;
  }[];
  const managers = orgProfiles.filter((person) => person.role === "manager");
  const msrs = orgProfiles.filter((person) => person.role === "msr");
  const doctors = (doctorData ?? []) as {
    id: string;
    full_name: string;
    specialty: string;
    city: string | null;
    territory_id: string | null;
    is_active: boolean;
  }[];
  const availableManagers = managers.filter((manager) =>
    (!territoryFilter || manager.territory_id === territoryFilter) &&
    (!managerFilter || manager.id === managerFilter),
  );
  const availableMsrs = msrs.filter((msr) =>
    (!territoryFilter || msr.territory_id === territoryFilter) &&
    (!managerFilter || msr.manager_id === managerFilter) &&
    (!msrFilter || msr.id === msrFilter),
  );
  const availableDoctors = doctors.filter((doctor) =>
    (!territoryFilter || doctor.territory_id === territoryFilter) &&
    (!specialtyFilter || doctor.specialty === specialtyFilter),
  );
  const specialties = [...new Set(
    doctors
      .filter((doctor) => !territoryFilter || doctor.territory_id === territoryFilter)
      .map((doctor) => doctor.specialty),
  )].sort((left, right) => left.localeCompare(right, "fr"));
  const selectedDoctorIds = doctors
    .filter((doctor) =>
      (!specialtyFilter || doctor.specialty === specialtyFilter) &&
      (!doctorFilter || doctor.id === doctorFilter)
    )
    .map((doctor) => doctor.id);
  const restrictDoctors = Boolean(specialtyFilter || doctorFilter);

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
  if (territoryFilter) feedbackQuery = feedbackQuery.eq("territory_id", territoryFilter);
  if (managerFilter) feedbackQuery = feedbackQuery.eq("manager_id", managerFilter);
  if (msrFilter) feedbackQuery = feedbackQuery.eq("msr_id", msrFilter);
  if (restrictDoctors) {
    feedbackQuery = selectedDoctorIds.length
      ? feedbackQuery.in("doctor_id", selectedDoctorIds)
      : feedbackQuery.eq("doctor_id", "00000000-0000-4000-8000-000000000000");
  }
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
  const msrsInScope = msrs.filter((msr) =>
    (!territoryFilter || msr.territory_id === territoryFilter) &&
    (!managerFilter || msr.manager_id === managerFilter || msr.id === managerFilter) &&
    (!msrFilter || msr.id === msrFilter)
  );
  const scopedMsrIds = msrsInScope.map((msr) => msr.id);
  const activeDoctorIds = new Set(
    doctors
      .filter((doctor) => doctor.is_active && (!restrictDoctors || selectedDoctorIds.includes(doctor.id)))
      .map((doctor) => doctor.id),
  );
  const portfoliosInScope = ((portfolioData ?? []) as { msr_id: string; doctor_id: string }[])
    .filter((assignment) =>
      scopedMsrIds.includes(assignment.msr_id) &&
      activeDoctorIds.has(assignment.doctor_id),
    );
  const portfolioDoctorIds = [...new Set(portfoliosInScope.map((assignment) => assignment.doctor_id))];
  const rollingStart = new Date();
  rollingStart.setUTCDate(rollingStart.getUTCDate() - 29);
  const endOfToday = new Date();
  endOfToday.setUTCHours(23, 59, 59, 999);
  const feedback30CategorySelect = categoryFilter
    ? "feedback_categories!inner(categories!inner(slug))"
    : "feedback_categories(categories(slug))";
  const { data: activity30, error: activity30Error } =
    scopedMsrIds.length && portfolioDoctorIds.length
      ? await (async () => {
          let query = supabase
            .from("feedbacks")
            .select(`msr_id, doctor_id, product_id, segment_id, region, ${feedback30CategorySelect}`)
            .eq("processing_status", "completed")
            .gte("created_at", rollingStart.toISOString())
            .lt("created_at", endOfToday.toISOString())
            .in("msr_id", scopedMsrIds)
            .in("doctor_id", portfolioDoctorIds);
          if (productFilter) query = query.eq("product_id", productFilter);
          if (segmentFilter) query = query.eq("segment_id", segmentFilter);
          if (regionFilter) query = query.eq("region", regionFilter);
          if (categoryFilter) query = query.eq("feedback_categories.categories.slug", categoryFilter);
          return await query;
        })()
      : { data: [], error: null };
  if (activity30Error) {
    console.error("Chargement de la couverture médicale impossible.", activity30Error);
    throw new Error(fr.errors.connectionError);
  }
  const coverage = msrsInScope.map((msr) => {
    const portfolio = new Set(
      portfoliosInScope
        .filter((assignment) => assignment.msr_id === msr.id)
        .map((assignment) => assignment.doctor_id),
    );
    const covered = new Set(
      ((activity30 ?? []) as { msr_id: string; doctor_id: string | null }[])
        .filter((feedback) => feedback.msr_id === msr.id && feedback.doctor_id)
        .map((feedback) => feedback.doctor_id as string),
    );
    const coveredCount = [...covered].filter((doctorId) => portfolio.has(doctorId)).length;
    return {
      name: msr.full_name,
      covered: coveredCount,
      total: portfolio.size,
      percentage: portfolio.size ? Math.round((coveredCount / portfolio.size) * 100) : 0,
    };
  });
  const coveredDoctorIds = new Set(
    ((activity30 ?? []) as { doctor_id: string | null }[])
      .map((feedback) => feedback.doctor_id)
      .filter((doctorId): doctorId is string => doctorId !== null),
  );
  const doctorById = new Map(doctors.map((doctor) => [doctor.id, doctor]));
  const notVisited = portfolioDoctorIds
    .filter((doctorId) => !coveredDoctorIds.has(doctorId))
    .map((doctorId) => doctorById.get(doctorId))
    .filter((doctor): doctor is (typeof doctors)[number] => doctor !== undefined)
    .sort((left, right) => left.full_name.localeCompare(right.full_name, "fr"))
    .slice(0, 100)
    .map((doctor) => ({ name: doctor.full_name, specialty: doctor.specialty, city: doctor.city }));
  const territoryNameById = new Map(territories.map((territory) => [territory.id, territory.name]));
  const territoryCounts = new Map<string, number>();
  const objectionCounts = new Map<string, number>();
  for (const feedback of rows) {
    if (feedback.territory_id) {
      const name = territoryNameById.get(feedback.territory_id) ?? fr.app.unknownValue;
      territoryCounts.set(name, (territoryCounts.get(name) ?? 0) + 1);
    }
    if (feedback.objection_or_need) {
      const specialty = feedback.doctor?.specialty ?? feedback.doctor_specialty ?? fr.app.unknownValue;
      const key = `${specialty}\u0000${feedback.objection_or_need}`;
      objectionCounts.set(key, (objectionCounts.get(key) ?? 0) + 1);
    }
  }
  const territoryFeedbackCounts = [...territoryCounts]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count);
  const objectionsBySpecialty = [...objectionCounts]
    .map(([key, count]) => {
      const [specialty, objection] = key.split("\u0000");
      return { specialty, objection, count };
    })
    .sort((left, right) => right.count - left.count)
    .slice(0, 10);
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
    insightQuery = territoryFilter
      ? insightQuery.eq("territory_id", territoryFilter)
      : insightQuery.is("territory_id", null);
    insightQuery = managerFilter
      ? insightQuery.eq("manager_id", managerFilter)
      : insightQuery.is("manager_id", null);
    insightQuery = msrFilter
      ? insightQuery.eq("msr_id", msrFilter)
      : insightQuery.is("msr_id", null);
    insightQuery = doctorFilter
      ? insightQuery.eq("doctor_id", doctorFilter)
      : insightQuery.is("doctor_id", null);
    insightQuery = specialtyFilter
      ? insightQuery.eq("doctor_specialty", specialtyFilter)
      : insightQuery.is("doctor_specialty", null);
    const { data: insightData, error: insightError } = await insightQuery.maybeSingle();
    if (insightError) {
      console.error("Chargement de la synthèse impossible.", insightError);
      throw new Error(fr.errors.insights);
    }
    latestInsight = insightData;
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <AppHeader
        navigation={
          profile.role === "admin"
            ? [
                { href: "/admin", label: fr.app.adminLink },
                { href: "/alerts", label: fr.app.alertsLink },
              ]
            : []
        }
      />
      <header className="relative mb-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-6 text-white shadow-xl shadow-slate-950/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-32 h-80 w-80 rounded-full border-[34px] border-white/[0.05]" />
        <div className="relative flex items-end justify-between gap-5">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-teal-200">{fr.app.dashboardEyebrow}</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr.app.dashboardTitle}</h1>
            <p className="mt-2 text-sm text-slate-300">{fr.app.dashboardSubtitle}</p>
          </div>
          <span aria-hidden="true" className="hidden h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-teal-100 sm:flex">
            <DashboardIcon />
          </span>
        </div>
      </header>

      <form
        action="/dashboard"
        className="grid gap-3 rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-4 shadow-[0_12px_30px_-24px_rgba(15,23,42,.35)] backdrop-blur sm:grid-cols-2 sm:p-5 lg:grid-cols-4 xl:grid-cols-6"
      >
        <div className="sm:col-span-2 lg:col-span-4 xl:col-span-6">
          <h2 className="text-sm font-bold text-slate-900">{fr.app.dashboardFilterIntro}</h2>
        </div>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterTerritory}
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10 disabled:bg-slate-100"
            disabled={profile.role === "manager"}
            name="territory"
            defaultValue={territoryFilter}
          >
            <option value="">{fr.app.territoryAll}</option>
            {territories.map((territory) => (
              <option key={territory.id} value={territory.id}>{territory.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterManager}
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10 disabled:bg-slate-100"
            disabled={profile.role === "manager"}
            name="manager"
            defaultValue={managerFilter}
          >
            <option value="">{fr.app.managerAll}</option>
            {availableManagers.map((manager) => (
              <option key={manager.id} value={manager.id}>{manager.full_name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterMsr}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="msr" defaultValue={msrFilter}>
            <option value="">{fr.app.msrAll}</option>
            {availableMsrs.map((msr) => (
              <option key={msr.id} value={msr.id}>{msr.full_name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterDoctorSpecialty}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="specialty" defaultValue={specialtyFilter}>
            <option value="">{fr.app.specialtyAll}</option>
            {specialties.map((specialty) => (
              <option key={specialty} value={specialty}>{specialty}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterDoctor}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="doctor" defaultValue={doctorFilter}>
            <option value="">{fr.app.doctorAll}</option>
            {availableDoctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterProduct}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="product" defaultValue={productFilter}>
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
            <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="segment" defaultValue={segmentFilter}>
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
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="region" defaultValue={regionFilter}>
            <option value="">{fr.app.filterAll}</option>
            {regions.map((region) => (
              <option key={region} value={region}>{region}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterCategory}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" name="category" defaultValue={categoryFilter}>
            <option value="">{fr.app.filterAll}</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>{category.label_fr}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterFrom}
          <input className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" type="date" name="from" defaultValue={from} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.filterTo}
          <input className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10" type="date" name="to" defaultValue={to} />
        </label>
        <button className="min-h-11 self-end rounded-xl bg-teal-800 px-4 font-semibold text-white shadow-sm shadow-teal-900/15 transition hover:bg-teal-900" type="submit">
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
      <CrmWidgets
        coverage={coverage}
        notVisited={notVisited}
        objections={objectionsBySpecialty}
        territories={territoryFeedbackCounts}
      />
      <InsightsPanel
        category={categoryFilter}
        doctor={doctorFilter}
        from={from}
        initialCreatedAt={latestInsight?.created_at ?? null}
        initialSummary={latestInsight ? parseInsight(latestInsight.text) : null}
        key={`${from}:${to}:${productFilter}:${segmentFilter}:${regionFilter}:${categoryFilter}:${territoryFilter}:${managerFilter}:${msrFilter}:${doctorFilter}:${specialtyFilter}`}
        manager={managerFilter}
        msr={msrFilter}
        product={productFilter}
        region={regionFilter}
        segment={segmentFilter}
        specialty={specialtyFilter}
        territory={territoryFilter}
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
  const accent = label === fr.app.kpiNegative
    ? "border-t-rose-400"
    : label === fr.app.kpiNeedsReview
      ? "border-t-amber-400"
      : label === fr.app.kpiPositive
        ? "border-t-emerald-400"
        : label === fr.app.kpiMixed
          ? "border-t-indigo-400"
          : "border-t-teal-500";
  return (
    <article className={`rounded-2xl border border-slate-200/80 border-t-[3px] ${accent} bg-white p-4 shadow-[0_8px_24px_-20px_rgba(15,23,42,.35)] transition hover:-translate-y-0.5 hover:shadow-md`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </article>
  );
}

function DashboardIcon() {
  return (
    <svg aria-hidden="true" className="h-7 w-7" fill="none" viewBox="0 0 24 24">
      <path d="M4 19V5m0 14h16" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
      <path d="m7 15 3.2-3.5 2.7 2 4.8-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      <circle cx="17.7" cy="7.5" r="1.5" fill="currentColor" />
    </svg>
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
