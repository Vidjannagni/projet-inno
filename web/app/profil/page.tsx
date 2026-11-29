import Link from "next/link";
import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import { MsrBottomNav } from "@/app/msr-bottom-nav";

export const dynamic = "force-dynamic";

const roleLabels: Record<string, string> = {
  msr: fr.app.roleMsr,
  manager: fr.app.roleManager,
  marketing: fr.app.roleMarketing,
  pharmacovigilance: fr.app.rolePharmacovigilance,
  admin: fr.app.roleAdmin,
};

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, region, manager_id, territory_id")
    .eq("id", user.id)
    .single();
  if (error || !profile) {
    console.error("Chargement du profil impossible.", error);
    redirect("/login");
  }
  if (profile.role !== "msr") redirect("/");

  const [
    { data: manager, error: managerError },
    { data: territory, error: territoryError },
  ] = await Promise.all([
    profile.manager_id
      ? supabase.from("profiles").select("full_name").eq("id", profile.manager_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    profile.territory_id
      ? supabase.from("territories").select("name").eq("id", profile.territory_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (managerError || territoryError) {
    console.error("Chargement des informations organisationnelles impossible.", managerError ?? territoryError);
    throw new Error(fr.errors.loadRecent);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
      <AppHeader />
      <h1 className="mb-5 text-2xl font-bold text-slate-900">{fr.app.profileTitle}</h1>
      <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5 shadow-sm">
        <ProfileField label={fr.app.profileName} value={profile.full_name ?? fr.app.unknownValue} />
        <ProfileField label={fr.app.profileEmail} value={user.email ?? fr.app.unknownValue} />
        <ProfileField label={fr.app.profileRole} value={roleLabels[profile.role] ?? profile.role} />
        <ProfileField label={fr.app.managerLabel} value={manager?.full_name ?? fr.app.profileNoManager} />
        <ProfileField label={fr.app.territoryLabel} value={territory?.name ?? profile.region ?? fr.app.profileNoTerritory} />
      </dl>
      <Link
        className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-teal-800 px-5 font-semibold text-white hover:bg-teal-900"
        href="/"
      >
        {fr.app.backToDoctors}
      </Link>
      <MsrBottomNav />
    </main>
  );
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-3">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="text-sm font-semibold text-slate-900 sm:col-span-2">{value}</dd>
    </div>
  );
}
