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
    .select("role, region")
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

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {fr.app.doctorsTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{fr.app.doctorsSubtitle}</p>
      </header>
      <DoctorPortfolio doctors={portfolio} />
      <MsrBottomNav />
    </main>
  );
}
