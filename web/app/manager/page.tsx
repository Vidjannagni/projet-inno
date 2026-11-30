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
  const weeklyTotal = [...weeklyCounts.values()].reduce((total, count) => total + count, 0);
  const portfolioTotal = [...portfolioCounts.values()].reduce((total, portfolio) => total + portfolio.size, 0);
  const coveredTotal = [...coveredCounts.values()].reduce((total, covered) => total + covered.size, 0);
  const overallCoverage = formatPercentage(coveredTotal, portfolioTotal);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="relative mb-7 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-6 text-white shadow-xl shadow-teal-950/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-32 h-80 w-80 rounded-full border-[34px] border-white/[0.06]" />
        <div className="relative grid items-end gap-7 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-teal-50">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-200" />
              {fr.app.territoryPrefix} {territory?.name ?? profile.region ?? fr.app.profileNoTerritory}
            </p>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">{fr.app.managerWelcome}</h1>
            <p className="mt-2 max-w-lg text-sm leading-6 text-teal-50/85">{fr.app.managerIntro}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:w-64 sm:grid-cols-1">
            <HeroStat label={fr.app.teamCount.replace("{count}", String(msrs.length))} value={String(msrs.length)} />
            <HeroStat label={fr.app.activityThisWeek} value={String(weeklyTotal)} suffix={fr.app.feedbackCountLabel} />
            <HeroStat label={fr.app.portfolioCovered} value={`${overallCoverage} %`} />
          </div>
        </div>
      </header>
      <section>
        <div className="mb-4 flex items-end justify-between gap-3 px-1">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">{fr.app.msrListTitle}</h2>
            <p className="mt-1 text-sm text-slate-500">{fr.app.teamOverview}</p>
          </div>
          <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200">
            {fr.app.teamCount.replace("{count}", String(msrs.length))}
          </span>
        </div>
        {msrs.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center text-sm text-slate-600 shadow-sm">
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
                    className="group block rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_24px_-20px_rgba(15,23,42,.4)] transition duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-[0_18px_32px_-20px_rgba(15,118,110,.4)]"
                    href={`/manager/msr/${msr.id}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-sm font-bold text-teal-800">
                        {msrInitials(msr.full_name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-base font-semibold text-slate-900 group-hover:text-teal-900">{msr.full_name}</h3>
                        <p className="mt-0.5 text-xs text-slate-500">{fr.app.msrDoctorsTitle}</p>
                      </div>
                      <span aria-hidden="true" className="text-slate-300 transition group-hover:text-teal-700">→</span>
                    </div>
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
    <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className="mt-1 font-bold text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

function HeroStat({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur sm:p-4">
      <p className="text-xl font-bold leading-none">{value}</p>
      <p className="mt-1.5 text-[11px] leading-4 text-teal-50/80 sm:text-xs">
        {suffix ? `${label} ${suffix}` : label}
      </p>
    </div>
  );
}

function msrInitials(name: string) {
  return name.trim().split(/\s+/u).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("fr") ?? "").join("");
}
