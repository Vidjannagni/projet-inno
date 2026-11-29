import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import { FeedbackHistory, type FeedbackHistoryItem } from "@/app/feedback-history";
import { MsrBottomNav } from "@/app/msr-bottom-nav";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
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

  const { data, error } = await supabase
    .from("feedbacks")
    .select(`
      id, created_at, processing_status, product_label_ai, objection_or_need, sentiment,
      doctor:doctors(id, full_name),
      feedback_categories(categories(label_fr))
    `)
    .eq("msr_id", user.id)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("Chargement de l’historique impossible.", error);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="mb-5">
        <h1 className="text-2xl font-bold text-slate-900">{fr.app.historyTitle}</h1>
      </header>
      <FeedbackHistory feedbacks={(data ?? []) as unknown as FeedbackHistoryItem[]} showDoctor />
      <p className="mt-4 text-center text-xs text-slate-500">{fr.app.historyLimit}</p>
      <MsrBottomNav />
    </main>
  );
}
