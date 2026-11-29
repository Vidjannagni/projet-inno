import { redirect } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/app/app-header";
import type {
  DashboardCategory,
  DashboardProduct,
  DashboardSegment,
} from "@/lib/dashboard";
import { AdminManager, type AdminUser } from "./admin-manager";
import { AdminCrmManager } from "./admin-crm-manager";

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
    { data: territoryRows, error: territoriesError },
    { data: doctorRows, error: doctorsError },
    { data: portfolioRows, error: portfoliosError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, region, manager_id, territory_id")
      .order("full_name"),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    supabase
      .from("products")
      .select("id, name, brand, segment_id, form_hint, presentations, active, therapeutic_segments(name)")
      .order("brand"),
    supabase.from("therapeutic_segments").select("id, name, active").order("name"),
    supabase.from("categories").select("id, slug, label_fr, active").order("label_fr"),
    supabase.from("territories").select("id, name, kind, parent_id").order("name"),
    supabase
      .from("doctors")
      .select("id, full_name, specialty, city, territory_id, sector, priority, is_active, external_ref")
      .order("full_name"),
    supabase.from("msr_doctors").select("msr_id, doctor_id, visit_frequency_days"),
  ]);
  if (
    usersError || authUsersError || productsError || segmentsError || categoriesError ||
    territoriesError || doctorsError || portfoliosError
  ) {
    console.error("Chargement de l’administration impossible.", {
      usersError,
      authUsersError,
      productsError,
      segmentsError,
      categoriesError,
      territoriesError,
      doctorsError,
      portfoliosError,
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
  const territories = (territoryRows ?? []) as {
    id: string;
    name: string;
    kind: "city" | "region";
    parent_id: string | null;
  }[];
  const doctors = (doctorRows ?? []) as {
    id: string;
    full_name: string;
    specialty: string;
    city: string | null;
    territory_id: string | null;
    sector: "public" | "private" | "mixed" | null;
    priority: "A" | "B" | "C";
    is_active: boolean;
    external_ref: string | null;
  }[];
  const msrs = users
    .filter((user) => user.role === "msr")
    .map((user) => ({
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      manager_id: user.manager_id,
      territory_id: user.territory_id,
    }));
  const managers = users
    .filter((user) => user.role === "manager")
    .map((user) => ({ id: user.id, full_name: user.full_name, territory_id: user.territory_id }));

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <AppHeader
        navigation={[
          { href: "/dashboard", label: fr.app.dashboardLink },
          { href: "/alerts", label: fr.app.alertsLink },
        ]}
      />
      <header className="mb-7">
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{fr.app.adminTitle}</h1>
      </header>
      <AdminManager
        categories={categories}
        products={products}
        segments={segments}
        users={users}
      />
      <AdminCrmManager
        doctors={doctors}
        managers={managers}
        msrs={msrs}
        portfolios={portfolioRows ?? []}
        territories={territories}
      />
    </main>
  );
}
