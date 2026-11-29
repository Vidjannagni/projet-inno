import { NextResponse } from "next/server";
import { z } from "zod";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const payloadSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("territory.save"),
    id: uuid.optional(),
    name: z.string().trim().min(1).max(120),
    kind: z.enum(["city", "region"]),
    parent_id: uuid.nullable().optional(),
  }),
  z.object({ action: z.literal("territory.delete"), id: uuid }),
  z.object({
    action: z.literal("doctor.save"),
    id: uuid.optional(),
    full_name: z.string().trim().min(1).max(160),
    specialty: z.string().trim().min(1).max(120),
    city: z.string().trim().max(120).nullable(),
    territory_id: uuid.nullable(),
    sector: z.enum(["public", "private", "mixed"]).nullable(),
    priority: z.enum(["A", "B", "C"]),
    external_ref: z.string().trim().max(120).nullable(),
    is_active: z.boolean(),
  }),
  z.object({ action: z.literal("doctor.deactivate"), id: uuid }),
  z.object({
    action: z.literal("portfolio.assign"),
    msr_id: uuid,
    doctor_ids: z.array(uuid).min(1).max(200),
    visit_frequency_days: z.number().int().positive().nullable(),
  }),
  z.object({
    action: z.literal("portfolio.remove"),
    msr_id: uuid,
    doctor_id: uuid,
  }),
  z.object({
    action: z.literal("profile.assign"),
    msr_id: uuid,
    manager_id: uuid,
    territory_id: uuid,
  }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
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
    return NextResponse.json({ error: fr.errors.admin }, { status: 500 });
  }
  if (profile.role !== "admin") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }

  const payload = parsed.data;
  let error: { message: string } | null = null;
  switch (payload.action) {
    case "territory.save": {
      const values = {
        name: payload.name,
        kind: payload.kind,
        parent_id: payload.parent_id ?? null,
      };
      const result = payload.id
        ? await supabase.from("territories").update(values).eq("id", payload.id)
        : await supabase.from("territories").insert(values);
      error = result.error;
      break;
    }
    case "territory.delete": {
      const result = await supabase.from("territories").delete().eq("id", payload.id);
      error = result.error;
      break;
    }
    case "doctor.save": {
      const values = {
        full_name: payload.full_name,
        specialty: payload.specialty,
        city: payload.city || null,
        territory_id: payload.territory_id,
        sector: payload.sector,
        priority: payload.priority,
        external_ref: payload.external_ref || null,
        is_active: payload.is_active,
      };
      const result = payload.id
        ? await supabase.from("doctors").update(values).eq("id", payload.id)
        : await supabase.from("doctors").insert(values);
      error = result.error;
      break;
    }
    case "doctor.deactivate": {
      const result = await supabase
        .from("doctors")
        .update({ is_active: false })
        .eq("id", payload.id);
      error = result.error;
      break;
    }
    case "portfolio.assign": {
      const rows = [...new Set(payload.doctor_ids)].map((doctor_id) => ({
        msr_id: payload.msr_id,
        doctor_id,
        visit_frequency_days: payload.visit_frequency_days,
      }));
      const result = await supabase
        .from("msr_doctors")
        .upsert(rows, { onConflict: "msr_id,doctor_id" });
      error = result.error;
      break;
    }
    case "portfolio.remove": {
      const result = await supabase
        .from("msr_doctors")
        .delete()
        .eq("msr_id", payload.msr_id)
        .eq("doctor_id", payload.doctor_id);
      error = result.error;
      break;
    }
    case "profile.assign": {
      const result = await supabase.rpc("admin_assign_msr_hierarchy", {
        target_msr_id: payload.msr_id,
        target_manager_id: payload.manager_id,
        target_territory_id: payload.territory_id,
      });
      error = result.error;
      break;
    }
  }

  if (error) {
    console.error(`Action CRM ${payload.action} impossible.`, error);
    return NextResponse.json({ error: fr.errors.admin }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}
