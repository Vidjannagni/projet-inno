import { NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  let payload: { corrections?: unknown };
  try {
    payload = (await request.json()) as { corrections?: unknown };
  } catch {
    return NextResponse.json({ error: fr.errors.corrections }, { status: 400 });
  }
  if (
    !payload.corrections ||
    typeof payload.corrections !== "object" ||
    Array.isArray(payload.corrections)
  ) {
    return NextResponse.json({ error: fr.errors.corrections }, { status: 400 });
  }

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
  if (profile.role !== "marketing" && profile.role !== "admin") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  const { id } = await context.params;
  const { error } = await supabase.rpc("correct_feedback", {
    target_feedback_id: id,
    corrections: payload.corrections,
  });
  if (error) {
    console.error(`Correction du retour ${id} impossible.`, error);
    return NextResponse.json({ error: fr.errors.corrections }, { status: 400 });
  }

  return NextResponse.json({ updated: true });
}
