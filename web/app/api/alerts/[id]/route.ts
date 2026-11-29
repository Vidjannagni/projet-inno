import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (profile.role !== "pharmacovigilance") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  const { id } = await context.params;
  const { data: alert, error } = await supabase
    .from("alerts")
    .update({
      status: "treated",
      treated_by: user.id,
      treated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "open")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error(`Traitement de l’alerte ${id} impossible.`, error);
    return NextResponse.json({ error: fr.errors.alert }, { status: 500 });
  }
  if (!alert) {
    return NextResponse.json({ error: fr.errors.alertNotOpen }, { status: 409 });
  }
  return NextResponse.json({ updated: true });
}
