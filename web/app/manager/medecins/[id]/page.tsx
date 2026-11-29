import Link from "next/link";
import { notFound } from "next/navigation";
import { fr } from "@/lib/i18n";
import { AppHeader } from "@/app/app-header";
import { FeedbackHistory, type FeedbackHistoryItem } from "@/app/feedback-history";
import { requireManager } from "../../manager-data";

export const dynamic = "force-dynamic";

export default async function ManagerDoctorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase } = await requireManager();
  const { data: doctor, error: doctorError } = await supabase
    .from("doctors")
    .select("id, full_name, specialty, city")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();
  if (doctorError) {
    console.error("Chargement du médecin impossible.", doctorError);
    throw new Error(fr.errors.loadRecent);
  }
  if (!doctor) notFound();

  const { data: feedbackData, error: feedbackError } = await supabase
    .from("feedbacks")
    .select(`
      id, created_at, processing_status, product_label_ai, objection_or_need, sentiment,
      doctor:doctors(id, full_name),
      feedback_categories(categories(label_fr))
    `)
    .eq("doctor_id", doctor.id)
    .order("created_at", { ascending: false })
    .limit(300);
  if (feedbackError) {
    console.error("Chargement de l’historique territorial impossible.", feedbackError);
    throw new Error(fr.errors.loadRecent);
  }
  const feedbacks = (feedbackData ?? []) as unknown as FeedbackHistoryItem[];
  const productCounts = new Map<string, number>();
  const objectionCounts = new Map<string, number>();
  for (const feedback of feedbacks) {
    if (feedback.product_label_ai) {
      productCounts.set(feedback.product_label_ai, (productCounts.get(feedback.product_label_ai) ?? 0) + 1);
    }
    if (feedback.objection_or_need) {
      objectionCounts.set(feedback.objection_or_need, (objectionCounts.get(feedback.objection_or_need) ?? 0) + 1);
    }
  }
  const topProducts = [...productCounts].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const topObjections = [...objectionCounts].sort((a, b) => b[1] - a[1]).slice(0, 3);

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <Link className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-teal-800" href="/manager">
        ← {fr.app.managerHomeTitle}
      </Link>
      <header className="mb-5">
        <h1 className="text-2xl font-bold text-slate-900">{doctor.full_name}</h1>
        <p className="mt-1 text-sm text-slate-600">{doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}</p>
      </header>
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <RankedList title={fr.app.productsChart} items={topProducts} />
        <RankedList title={fr.app.insightsObjections} items={topObjections} />
      </div>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{fr.app.doctorAggregateTitle}</h2>
        <FeedbackHistory emptyMessage={fr.app.noManagerFeedback} feedbacks={feedbacks} showDoctor />
      </section>
    </main>
  );
}

function RankedList({ title, items }: { title: string; items: [string, number][] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="mb-2 text-sm font-semibold text-slate-700">{title}</h2>
      {items.length ? (
        <ol className="space-y-2">
          {items.map(([name, count]) => (
            <li className="flex justify-between gap-3 text-sm" key={name}>
              <span className="text-slate-700">{name}</span>
              <span className="font-semibold text-slate-900">{count}</span>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-slate-500">{fr.app.chartNoData}</p>}
    </section>
  );
}
