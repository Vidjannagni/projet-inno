import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import { AlertList, type PharmacovigilanceAlert } from "./alert-list";

type SearchParams = Record<string, string | string[] | undefined>;

export const dynamic = "force-dynamic";

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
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
  if (profile.role !== "pharmacovigilance" && profile.role !== "admin") {
    redirect("/");
  }

  const params = await searchParams;
  const requestedStatus = Array.isArray(params.status) ? params.status[0] : params.status;
  const status = requestedStatus === "treated" ? "treated" : "open";
  let query = supabase
    .from("alerts")
    .select(`
      id, status, created_at, treated_at,
      feedback:feedbacks(
        id, region, product_label_ai, segment:therapeutic_segments(name),
        adverse_event_excerpt, doctor_specialty, created_at
      )
    `)
    .order("created_at", { ascending: false })
    .limit(1000);
  query = query.eq("status", status);
  const { data, error } = await query;
  if (error) {
    console.error("Chargement des alertes impossible.", error);
    throw new Error(fr.errors.alert);
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <AppHeader
        navigation={
          profile.role === "admin"
            ? [
                { href: "/admin", label: fr.app.adminLink },
                { href: "/dashboard", label: fr.app.dashboardLink },
              ]
            : []
        }
      />
      <header className="mb-6">
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{fr.app.alertsTitle}</h1>
      </header>
      <nav aria-label={fr.app.alertsTitle} className="mb-5 flex gap-2">
        <a
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            status === "open" ? "bg-teal-800 text-white" : "bg-white text-slate-700"
          }`}
          href="/alerts?status=open"
        >
          {fr.app.alertsOpen}
        </a>
        <a
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            status === "treated" ? "bg-teal-800 text-white" : "bg-white text-slate-700"
          }`}
          href="/alerts?status=treated"
        >
          {fr.app.alertsTreated}
        </a>
      </nav>
      <AlertList
        alerts={(data ?? []) as unknown as PharmacovigilanceAlert[]}
        canTreat={profile.role === "pharmacovigilance"}
      />
    </main>
  );
}
