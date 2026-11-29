import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const metadata = {
    environment: process.env.VERCEL_ENV ?? "development",
    commit_sha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    llm_provider: process.env.LLM_PROVIDER ?? "mock",
    stt_provider: process.env.STT_PROVIDER ?? "mock",
  };

  try {
    const { count, error } = await createAdminClient()
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("active", true);
    if (error) throw error;

    return NextResponse.json(
      {
        status: "ok",
        ...metadata,
        products_loaded: count ?? 0,
        supabase_reachable: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Vérification de santé Supabase impossible.", error);
    return NextResponse.json(
      {
        status: "degraded",
        ...metadata,
        products_loaded: null,
        supabase_reachable: false,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
