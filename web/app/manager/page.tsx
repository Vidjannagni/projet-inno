import Link from "next/link";
import { fr } from "@/lib/i18n";
import { AppHeader } from "@/app/app-header";
import { formatPercentage, requireManager } from "./manager-data";

export const dynamic = "force-dynamic";

type MsrRow = {
  id: string;
  full_name: string;
};

export default async function ManagerHomePage() {
  const { supabase, user, profile } = await requireManager();
  let msrQuery = supabase
    .from("profiles")
    .select("id, full_name")
    .eq("role", "msr");
  msrQuery = profile.territory_id
    ? msrQuery.or(`manager_id.eq.${user.id},territory_id.eq.${profile.territory_id}`)
    : msrQuery.eq("manager_id", user.id);
  const { data: msrData, error: msrError } = await msrQuery.order("full_name");
  if (msrError) {
    console.error("Chargement de l’équipe impossible.", msrError);
    throw new Error(fr.errors.loadRecent);
  }
  const msrs = (msrData ?? []) as MsrRow[];
  const msrIds = msrs.map((msr) => msr.id);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);
  const monthStart = new Date();
  monthStart.setDate(monthStart.getDate() - 29);
  monthStart.setHours(0, 0, 0, 0);
  const [{ data: portfolioData, error: portfolioError }, { data: activityData, error: activityError }] =
    msrIds.length
      ? await Promise.all([
          supabase.from("msr_doctors").select("msr_id, doctor_id").in("msr_id", msrIds),
          supabase
            .from("feedbacks")
            .select("msr_id, doctor_id, created_at")
            .in("msr_id", msrIds)
            .gte("created_at", monthStart.toISOString())
            .order("created_at", { ascending: false }),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
  if (portfolioError || activityError) {
    console.error("Chargement de l’activité territoriale impossible.", portfolioError ?? activityError);
    throw new Error(fr.errors.loadRecent);
  }

  const portfolioCounts = new Map<string, Set<string>>();
  for (const assignment of portfolioData ?? []) {
    if (!assignment.msr_id || !assignment.doctor_id) continue;
    const portfolio = portfolioCounts.get(assignment.msr_id) ?? new Set<string>();
    portfolio.add(assignment.doctor_id);
    portfolioCounts.set(assignment.msr_id, portfolio);
  }
  const weeklyCounts = new Map<string, number>();
  const coveredCounts = new Map<string, Set<string>>();
  for (const feedback of activityData ?? []) {
    if (!feedback.msr_id) continue;
    if (new Date(feedback.created_at) >= weekStart) {
      weeklyCounts.set(feedback.msr_id, (weeklyCounts.get(feedback.msr_id) ?? 0) + 1);
    }
    if (feedback.doctor_id) {
      const covered = coveredCounts.get(feedback.msr_id) ?? new Set<string>();
      covered.add(feedback.doctor_id);
      coveredCounts.set(feedback.msr_id, covered);
    }
  }

  const { data: territory, error: territoryError } = profile.territory_id
    ? await supabase.from("territories").select("name").eq("id", profile.territory_id).maybeSingle()
    : { data: null, error: null };
  if (territoryError) {
    console.error("Chargement du territoire impossible.", territoryError);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="mb-6">
        <p className="text-sm font-semibold text-teal-800">{fr.app.territoryPrefix}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {territory?.name ?? profile.region ?? fr.app.profileNoTerritory}
        </h1>
      </header>
      <section>
        <h2 className="mb-3 text-lg font-bold text-slate-900">{fr.app.msrListTitle}</h2>
        {msrs.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
            {fr.app.noTerritoryMsrs}
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {msrs.map((msr) => {
              const portfolioCount = portfolioCounts.get(msr.id)?.size ?? 0;
              const coveredCount = coveredCounts.get(msr.id)?.size ?? 0;
              return (
                <li key={msr.id}>
                  <Link
                    className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300 hover:shadow-md"
                    href={`/manager/msr/${msr.id}`}
                  >
                    <h3 className="text-base font-semibold text-slate-900">{msr.full_name}</h3>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <Metric label={fr.app.weeklyActivity} value={`${weeklyCounts.get(msr.id) ?? 0} ${fr.app.feedbackCountLabel}`} />
                      <Metric
                        label={fr.app.portfolioCoverage}
                        value={`${formatPercentage(coveredCount, portfolioCount)} %`}
                        detail={`${coveredCount}/${portfolioCount} ${fr.app.coveredDoctorsLabel}`}
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 font-bold text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}
