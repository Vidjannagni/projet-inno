import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import { FeedbackCapture } from "@/app/feedback-capture";
import { MsrBottomNav } from "@/app/msr-bottom-nav";

export const dynamic = "force-dynamic";

export default async function QuickFeedbackPage() {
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

  const { data: pending, error: pendingError } = await supabase
    .from("feedbacks")
    .select("id")
    .eq("msr_id", user.id)
    .eq("processing_status", "pending")
    .limit(1);
  if (pendingError) {
    console.error("Vérification des retours en cours impossible.", pendingError);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="mb-7 text-center">
        <h1 className="text-2xl font-bold text-slate-900">{fr.app.quickFeedbackTitle}</h1>
        <p className="mt-2 text-sm text-slate-600">{fr.app.quickFeedbackSubtitle}</p>
      </header>
      <FeedbackCapture hasPendingFeedback={(pending ?? []).length > 0} />
      <MsrBottomNav />
    </main>
  );
}
