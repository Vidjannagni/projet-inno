import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import { FeedbackCapture } from "@/app/feedback-capture";
import { FeedbackHistory, type FeedbackHistoryItem } from "@/app/feedback-history";
import { MsrBottomNav } from "@/app/msr-bottom-nav";

export const dynamic = "force-dynamic";

type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  city: string | null;
  priority: "A" | "B" | "C";
};

export default async function DoctorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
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
  if (profile.role !== "msr") redirect("/");

  const { data: doctorData, error: doctorError } = await supabase
    .from("doctors")
    .select("id, full_name, specialty, city, priority")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();
  if (doctorError) {
    console.error("Chargement du médecin impossible.", doctorError);
    throw new Error(fr.errors.loadRecent);
  }
  if (!doctorData) notFound();
  const doctor = doctorData as Doctor;

  const { data: feedbackData, error: feedbackError } = await supabase
    .from("feedbacks")
    .select(`
      id, created_at, processing_status, product_label_ai, objection_or_need, sentiment,
      doctor:doctors(id, full_name),
      feedback_categories(categories(label_fr))
    `)
    .eq("msr_id", user.id)
    .eq("doctor_id", doctor.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (feedbackError) {
    console.error("Chargement de l’historique médecin impossible.", feedbackError);
    throw new Error(fr.errors.loadRecent);
  }
  const feedbacks = (feedbackData ?? []) as unknown as FeedbackHistoryItem[];
  const { data: pendingData, error: pendingError } = await supabase
    .from("feedbacks")
    .select("id")
    .eq("msr_id", user.id)
    .eq("processing_status", "pending")
    .limit(1);
  if (pendingError) {
    console.error("Vérification des retours en cours impossible.", pendingError);
    throw new Error(fr.errors.loadRecent);
  }
  const lastProducts = [...new Set(
    feedbacks
      .map((feedback) => feedback.product_label_ai)
      .filter((product): product is string => Boolean(product)),
  )].slice(0, 3);

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <Link className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 hover:text-teal-950" href="/">
        <span aria-hidden="true">←</span> {fr.app.backToDoctors}
      </Link>
      <header className="relative mb-5 overflow-hidden rounded-[1.75rem] border border-white bg-white p-5 shadow-[0_16px_40px_-28px_rgba(15,23,42,.35)] sm:p-6">
        <div aria-hidden="true" className="absolute -right-10 -top-20 h-48 w-48 rounded-full bg-teal-50" />
        <div className="relative flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[1.35rem] bg-gradient-to-br from-teal-800 to-teal-600 text-lg font-bold text-white shadow-lg shadow-teal-900/15">
            {doctorInitials(doctor.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-700">{fr.app.doctorSpace}</p>
            <h1 className="mt-1 truncate text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">{doctor.full_name}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}
            </p>
          </div>
          <span className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${
            doctor.priority === "A" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"
          }`}>
            {fr.app.priorityBadge.replace("{priority}", doctor.priority)}
          </span>
        </div>
      </header>

      <section aria-label={fr.app.quickFeedbackTitle} className="mb-8 rounded-[1.75rem] border border-teal-100/80 bg-gradient-to-b from-teal-50/80 to-white p-4 shadow-[0_14px_36px_-28px_rgba(15,118,110,.4)] sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-800 text-white shadow-sm">
            <CaptureIcon />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">{fr.app.capturePanelTitle}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">{fr.app.capturePanelSubtitle}</p>
          </div>
        </div>
        <FeedbackCapture
          doctorId={doctor.id}
          doctorLabel={doctor.full_name}
          hasPendingFeedback={(pendingData ?? []).length > 0}
        />
      </section>

      {lastProducts.length > 0 && (
        <section className="mb-7 rounded-2xl border border-slate-200/80 bg-white/80 p-4">
          <h2 className="mb-3 text-sm font-bold text-slate-800">{fr.app.doctorProductsThread}</h2>
          <ul className="flex flex-wrap gap-2">
            {lastProducts.map((product) => (
              <li className="rounded-full border border-indigo-100 bg-indigo-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-900" key={product}>
                {product}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold tracking-tight text-slate-900">{fr.app.doctorHistoryTitle}</h2>
        <FeedbackHistory emptyMessage={fr.app.noDoctorFeedback} feedbacks={feedbacks} />
      </section>
      <MsrBottomNav />
    </main>
  );
}

function doctorInitials(name: string) {
  const parts = name.replace(/^(?:Dr\.?|Docteur)\s+/iu, "").trim().split(/\s+/u);
  return parts.slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("fr") ?? "").join("");
}

function CaptureIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
      <path d="M12 3v18M3 12h18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}
