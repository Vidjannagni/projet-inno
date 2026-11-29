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
      <Link className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-teal-800 hover:text-teal-950" href="/">
        ← {fr.app.backToDoctors}
      </Link>
      <header className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{doctor.full_name}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}
            </p>
          </div>
          <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900">
            {fr.app.priorityBadge.replace("{priority}", doctor.priority)}
          </span>
        </div>
      </header>

      <section aria-label={fr.app.quickFeedbackTitle} className="mb-8 rounded-2xl border border-teal-100 bg-teal-50/50 p-4 sm:p-6">
        <FeedbackCapture
          doctorId={doctor.id}
          doctorLabel={doctor.full_name}
          hasPendingFeedback={(pendingData ?? []).length > 0}
        />
      </section>

      {lastProducts.length > 0 && (
        <section className="mb-7">
          <h2 className="mb-2 text-sm font-semibold text-slate-700">{fr.app.doctorProductsThread}</h2>
          <ul className="flex flex-wrap gap-2">
            {lastProducts.map((product) => (
              <li className="rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-900" key={product}>
                {product}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold text-slate-900">{fr.app.doctorHistoryTitle}</h2>
        <FeedbackHistory emptyMessage={fr.app.noDoctorFeedback} feedbacks={feedbacks} />
      </section>
      <MsrBottomNav />
    </main>
  );
}
