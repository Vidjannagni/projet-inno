import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const ROLES = [
  "msr",
  "manager",
  "marketing",
  "pharmacovigilance",
  "admin",
] as const;

export async function POST(request: Request) {
  let payload: {
    email?: unknown;
    fullName?: unknown;
    password?: unknown;
    region?: unknown;
    role?: unknown;
    managerId?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ error: fr.errors.admin }, { status: 400 });
  }
  if (
    typeof payload.email !== "string" ||
    !payload.email.trim() ||
    typeof payload.fullName !== "string" ||
    !payload.fullName.trim() ||
    typeof payload.password !== "string" ||
    payload.password.length < 12 ||
    typeof payload.role !== "string" ||
    !ROLES.includes(payload.role as (typeof ROLES)[number]) ||
    (payload.region !== undefined && typeof payload.region !== "string") ||
    (payload.managerId !== undefined && typeof payload.managerId !== "string")
  ) {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user: actor },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !actor) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }
  const { data: actorProfile, error: actorProfileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", actor.id)
    .single();
  if (actorProfileError || !actorProfile) {
    console.error("Profil utilisateur introuvable.", actorProfileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (actorProfile.role !== "admin") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  const role = payload.role as (typeof ROLES)[number];
  const managerId = typeof payload.managerId === "string" ? payload.managerId || null : null;
  const admin = createAdminClient();
  if (managerId) {
    if (role !== "msr") {
      return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
    }
    const { data: manager, error: managerError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", managerId)
      .single();
    if (managerError || manager?.role !== "manager") {
      return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
    }
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: payload.email,
    password: payload.password,
    email_confirm: true,
    user_metadata: { full_name: payload.fullName },
  });
  if (createError || !created.user) {
    console.error("Création du compte Auth impossible.", createError);
    const errorMessage =
      createError?.code === "email_exists"
        ? fr.errors.userDuplicate
        : fr.errors.userCreate;
    return NextResponse.json({ error: errorMessage }, { status: 400 });
  }

  const { error: profileError } = await admin
    .from("profiles")
    .update({
      full_name: payload.fullName.trim(),
      role,
      region: typeof payload.region === "string" ? payload.region.trim() || null : null,
      manager_id: managerId,
    })
    .eq("id", created.user.id);

  if (profileError) {
    console.error("Configuration du profil créé impossible.", profileError);
    const { error: deleteError } = await admin.auth.admin.deleteUser(created.user.id);
    if (deleteError) {
      console.error("Nettoyage du compte Auth incomplet.", deleteError);
    }
    return NextResponse.json({ error: fr.errors.userCreate }, { status: 500 });
  }

  return NextResponse.json({ id: created.user.id }, { status: 201 });
}
