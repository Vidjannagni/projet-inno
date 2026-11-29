import { redirect } from "next/navigation";
import Link from "next/link";
import { fr } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type {
  DashboardCategory,
  DashboardProduct,
  DashboardSegment,
} from "@/lib/dashboard";
import { AdminManager, type AdminUser } from "./admin-manager";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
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
  if (profile.role !== "admin") redirect("/");

  const admin = createAdminClient();
  const [
    { data: profileRows, error: usersError },
    { data: authUsers, error: authUsersError },
    { data: productRows, error: productsError },
    { data: segmentRows, error: segmentsError },
    { data: categoryRows, error: categoriesError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, region, manager_id")
      .order("full_name"),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    supabase
      .from("products")
      .select("id, name, brand, segment_id, form_hint, presentations, active, therapeutic_segments(name)")
      .order("brand"),
    supabase.from("therapeutic_segments").select("id, name, active").order("name"),
    supabase.from("categories").select("id, slug, label_fr, active").order("label_fr"),
  ]);
  if (usersError || authUsersError || productsError || segmentsError || categoriesError) {
    console.error("Chargement de l’administration impossible.", {
      usersError,
      authUsersError,
      productsError,
      segmentsError,
      categoriesError,
    });
    throw new Error(fr.errors.admin);
  }

  const emailById = new Map(
    (authUsers.users ?? []).map((authUser) => [authUser.id, authUser.email ?? ""]),
  );
  const users = (profileRows ?? []).map((row) => ({
    ...row,
    email: emailById.get(row.id) ?? "",
  })) as AdminUser[];
  const products = (productRows ?? []).map((product) => {
    const relation = Array.isArray(product.therapeutic_segments)
      ? product.therapeutic_segments[0]
      : product.therapeutic_segments;
    return {
      ...product,
      brand: product.brand ?? product.name,
      segment_name: relation?.name ?? null,
    };
  }) as (DashboardProduct & { active: boolean })[];
  const segments = (segmentRows ?? []) as DashboardSegment[];
  const categories = (categoryRows ?? []) as unknown as (DashboardCategory & {
    id: string;
    active: boolean;
  })[];

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-7">
        <p className="text-sm font-semibold text-teal-800">{fr.app.name}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{fr.app.adminTitle}</h1>
        <nav className="mt-3 flex flex-wrap gap-4 text-sm font-medium text-teal-800">
          <Link href="/dashboard">{fr.app.dashboardLink}</Link>
          <Link href="/alerts">{fr.app.alertsLink}</Link>
        </nav>
      </header>
      <AdminManager
        categories={categories}
        products={products}
        segments={segments}
        users={users}
      />
    </main>
  );
}
