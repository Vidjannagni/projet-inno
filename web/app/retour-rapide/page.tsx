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
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <header className="relative mb-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-6 text-white shadow-xl shadow-teal-950/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-28 h-64 w-64 rounded-full border-[28px] border-white/[0.06]" />
        <div className="relative flex items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-teal-50">
            <QuickIcon />
          </span>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-teal-100">{fr.app.quickFeedback}</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{fr.app.quickFeedbackTitle}</h1>
            <p className="mt-2 max-w-lg text-sm leading-6 text-teal-50/85">{fr.app.quickFeedbackSubtitle}</p>
          </div>
        </div>
      </header>
      <section className="rounded-[1.75rem] border border-slate-200/80 bg-white/80 p-4 shadow-[0_14px_36px_-28px_rgba(15,23,42,.35)] sm:p-6">
        <FeedbackCapture hasPendingFeedback={(pending ?? []).length > 0} />
      </section>
      <MsrBottomNav />
    </main>
  );
}

function QuickIcon() {
  return (
    <svg aria-hidden="true" className="h-7 w-7" fill="none" viewBox="0 0 24 24">
      <path d="M12 3v18M3 12h18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
