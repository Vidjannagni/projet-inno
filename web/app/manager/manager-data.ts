import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireManager() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, region, manager_id, territory_id")
    .eq("id", user.id)
    .single();
  if (error || !profile) {
    console.error("Profil utilisateur introuvable.", error);
    redirect("/login");
  }
  if (profile.role !== "manager") redirect("/");
  return { supabase, user, profile };
}

export function formatPercentage(covered: number, total: number) {
  return total > 0 ? Math.round((covered / total) * 100) : 0;
}
