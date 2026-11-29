import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

const ROLES = [
  "msr",
  "manager",
  "marketing",
  "pharmacovigilance",
  "admin",
] as const;

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  let payload: {
    fullName?: unknown;
    role?: unknown;
    region?: unknown;
    managerId?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ error: fr.errors.admin }, { status: 400 });
  }
  if (
    typeof payload.fullName !== "string" ||
    typeof payload.role !== "string" ||
    !ROLES.includes(payload.role as (typeof ROLES)[number]) ||
    (payload.region !== undefined && typeof payload.region !== "string") ||
    (payload.managerId !== undefined && typeof payload.managerId !== "string")
  ) {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }
  const { data: actorProfile, error: actorProfileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (actorProfileError || !actorProfile) {
    console.error("Profil utilisateur introuvable.", actorProfileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (actorProfile.role !== "admin") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  const { id } = await context.params;
  const { error } = await supabase.rpc("admin_update_profile", {
    target_user_id: id,
    target_full_name: payload.fullName,
    target_role: payload.role,
    target_region: typeof payload.region === "string" ? payload.region : "",
    target_manager_id:
      typeof payload.managerId === "string" ? payload.managerId || null : null,
  });
  if (error) {
    console.error(`Mise à jour du profil ${id} impossible.`, error);
    return NextResponse.json({ error: fr.errors.admin }, { status: 400 });
  }
  return NextResponse.json({ updated: true });
}
