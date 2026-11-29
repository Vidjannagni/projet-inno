import Link from "next/link";
import { notFound } from "next/navigation";
import { fr } from "@/lib/i18n";
import { AppHeader } from "@/app/app-header";
import { FeedbackHistory, type FeedbackHistoryItem } from "@/app/feedback-history";
import { requireManager } from "../../manager-data";

export const dynamic = "force-dynamic";

export default async function ManagerMsrPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase } = await requireManager();
  const { data: msr, error: msrError } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", id)
    .eq("role", "msr")
    .maybeSingle();
  if (msrError) {
    console.error("Chargement du délégué impossible.", msrError);
    throw new Error(fr.errors.loadRecent);
  }
  if (!msr) notFound();

  const [{ data: portfolio, error: portfolioError }, { data: feedbackData, error: feedbackError }] =
    await Promise.all([
      supabase
        .from("msr_doctors")
        .select("doctor_id, doctor:doctors(id, full_name, specialty, city, priority)")
        .eq("msr_id", msr.id),
      supabase
        .from("feedbacks")
        .select(`
          id, created_at, processing_status, product_label_ai, objection_or_need, sentiment,
          doctor:doctors(id, full_name),
          feedback_categories(categories(label_fr))
        `)
        .eq("msr_id", msr.id)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
  if (portfolioError || feedbackError) {
    console.error("Chargement de l’activité du délégué impossible.", portfolioError ?? feedbackError);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <Link className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-teal-800" href="/manager">
        ← {fr.app.managerHomeTitle}
      </Link>
      <h1 className="mb-5 text-2xl font-bold text-slate-900">{msr.full_name}</h1>
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{fr.app.msrDoctorsTitle}</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(portfolio ?? []).map((assignment) => {
            const doctorRelation = assignment.doctor;
            const doctor = Array.isArray(doctorRelation) ? doctorRelation[0] : doctorRelation;
            if (!doctor) return null;
            return (
              <li key={doctor.id}>
                <Link
                  className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-300"
                  href={`/manager/medecins/${doctor.id}`}
                >
                  <p className="font-semibold text-slate-900">{doctor.full_name}</p>
                  <p className="mt-1 text-sm text-slate-600">{doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{fr.app.historyTitle}</h2>
        <FeedbackHistory feedbacks={(feedbackData ?? []) as unknown as FeedbackHistoryItem[]} showDoctor />
      </section>
    </main>
  );
}
