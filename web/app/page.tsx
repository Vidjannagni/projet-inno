import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "./app-header";
import { FeedbackCapture } from "./feedback-capture";

type RecentFeedback = {
  id: string;
  product_label_ai: string | null;
  objection_or_need: string | null;
  created_at: string;
  processing_status: "pending" | "completed" | "error" | "processing" | "failed";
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
  if (profile.role === "manager" || profile.role === "marketing") {
    redirect("/dashboard");
  }

  const { data: recentFeedback, error: feedbackError } = await supabase
    .from("feedbacks")
    .select("id, product_label_ai, objection_or_need, created_at, processing_status")
    .eq("msr_id", user.id)
    .order("created_at", { ascending: false })
    .limit(3);

  if (feedbackError) {
    console.error("Chargement des derniers retours impossible.", feedbackError);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 pb-10 pt-8 sm:justify-center sm:py-12">
      <AppHeader />
      <h1 className="mb-7 text-center text-xl font-semibold text-slate-800">
        {fr.app.homeTitle}
      </h1>
      <FeedbackCapture
        hasPendingFeedback={(recentFeedback ?? []).some(
          (feedback) => feedback.processing_status === "pending",
        )}
      />
      <section aria-label={fr.app.recentTitle} className="mt-8">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {fr.app.recentTitle}
        </h2>
        <RecentFeedbackList feedbacks={recentFeedback ?? []} />
      </section>
    </main>
  );
}

function RecentFeedbackList({ feedbacks }: { feedbacks: RecentFeedback[] }) {
  if (feedbacks.length === 0) {
    return <p className="mt-3 text-sm text-slate-500">{fr.app.emptyRecent}</p>;
  }

  return (
    <ul className="mt-3 divide-y divide-slate-200">
      {feedbacks.map((feedback) => (
        <li className="py-3" key={feedback.id}>
          <p className="text-sm font-medium text-slate-800">
            {feedback.product_label_ai ?? fr.app.unidentifiedProduct}
          </p>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600">
            {feedback.objection_or_need ?? fr.app.noSummary}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-500">
            {feedback.processing_status === "completed"
              ? fr.app.feedbackCompleted
              : feedback.processing_status === "error" || feedback.processing_status === "failed"
                ? fr.app.feedbackError
                : fr.app.feedbackPending}
          </p>
          <time
            className="mt-1 block text-xs text-slate-400"
            dateTime={feedback.created_at}
          >
            {new Date(feedback.created_at).toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "short",
            })}
          </time>
        </li>
      ))}
    </ul>
  );
}
