import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "./app-header";
import { DoctorPortfolio, type PortfolioDoctor } from "./doctor-portfolio";
import { MsrBottomNav } from "./msr-bottom-nav";

type PortfolioRow = {
  visit_frequency_days: number | null;
  doctor: PortfolioDoctor | PortfolioDoctor[] | null;
};

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, region, full_name")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    redirect("/login");
  }
  if (profile.role === "admin") redirect("/admin");
  if (profile.role === "pharmacovigilance") redirect("/alerts");
  if (profile.role === "marketing") {
    redirect("/dashboard");
  }

  if (profile.role === "manager") {
    redirect("/manager");
  }

  const { data: portfolioRows, error: portfolioError } = await supabase
    .from("msr_doctors")
    .select("visit_frequency_days, doctor:doctors!inner(id, full_name, specialty, city, priority, is_active)")
    .eq("msr_id", user.id)
    .eq("doctor.is_active", true);
  if (portfolioError) {
    console.error("Chargement du portefeuille médecins impossible.", portfolioError);
    throw new Error(fr.errors.loadRecent);
  }

  const doctors: PortfolioDoctor[] = [];
  for (const row of (portfolioRows ?? []) as unknown as PortfolioRow[]) {
    const doctor = Array.isArray(row.doctor) ? row.doctor[0] : row.doctor;
    if (doctor) {
      doctors.push({
        ...doctor,
        visit_frequency_days: row.visit_frequency_days,
        last_feedback_at: null,
      });
    }
  }
  const doctorIds = doctors.map((doctor) => doctor.id);
  const { data: feedbackRows, error: feedbackError } = doctorIds.length
    ? await supabase
        .from("feedbacks")
        .select("doctor_id, created_at")
        .eq("msr_id", user.id)
        .in("doctor_id", doctorIds)
        .order("created_at", { ascending: false })
    : { data: [], error: null };
  if (feedbackError) {
    console.error("Chargement des derniers retours médecins impossible.", feedbackError);
    throw new Error(fr.errors.loadRecent);
  }
  const lastFeedbackByDoctor = new Map<string, string>();
  for (const feedback of feedbackRows ?? []) {
    if (feedback.doctor_id && !lastFeedbackByDoctor.has(feedback.doctor_id)) {
      lastFeedbackByDoctor.set(feedback.doctor_id, feedback.created_at);
    }
  }
  const portfolio = doctors.map((doctor) => ({
    ...doctor,
    last_feedback_at: lastFeedbackByDoctor.get(doctor.id) ?? null,
  }));
  const dueCount = portfolio.filter(isDue).length;
  const firstName = profile.full_name.trim().split(/\s+/u)[0] || profile.full_name;

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="relative mb-7 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-6 text-white shadow-xl shadow-teal-950/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-32 h-80 w-80 rounded-full border-[34px] border-white/[0.06]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-28 h-64 w-64 rounded-full border border-white/[0.08]" />
        <div className="relative grid items-end gap-8 sm:grid-cols-[1fr_auto]">
          <div className="max-w-xl">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-teal-50 backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-200" />
              {fr.app.homeTerritory}: {profile.region ?? fr.app.profileNoTerritory}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {fr.app.homeGreeting.replace("{name}", firstName)}
            </h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-teal-50/85 sm:text-base">
              {fr.app.homeIntro}
            </p>
            <p className="mt-5 text-xs font-medium text-teal-100/70">{fr.app.homeToday}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:w-64 sm:grid-cols-1">
            <HeroStat
              label={fr.app.homePortfolioCount}
              value={String(portfolio.length)}
              icon={<DoctorIcon />}
            />
            <HeroStat
              label={fr.app.homeDueCount}
              value={String(dueCount)}
              icon={<CalendarIcon />}
              urgent={dueCount > 0}
            />
          </div>
        </div>
      </header>
      <DoctorPortfolio doctors={portfolio} />
      <MsrBottomNav />
    </main>
  );
}

function isDue(doctor: PortfolioDoctor) {
  if (!doctor.visit_frequency_days) return false;
  if (!doctor.last_feedback_at) return true;
  return (
    (Date.now() - new Date(doctor.last_feedback_at).getTime()) / 86_400_000 >=
    doctor.visit_frequency_days
  );
}

function HeroStat({
  label,
  value,
  icon,
  urgent = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  urgent?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur sm:p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
        urgent ? "bg-amber-300/20 text-amber-100" : "bg-teal-200/15 text-teal-100"
      }`}>
        {icon}
      </span>
      <div>
        <p className="text-xl font-bold leading-none">{value}</p>
        <p className="mt-1.5 text-[11px] leading-4 text-teal-50/80 sm:text-xs">{label}</p>
      </div>
    </div>
  );
}

function DoctorIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 8h5m-2.5-2.5v5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
      <rect height="16" rx="2.5" stroke="currentColor" strokeWidth="1.7" width="17" x="3.5" y="5" />
      <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h3m-3 3h6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}
