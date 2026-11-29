import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: mocks.query,
      }),
    }),
  }),
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    mocks.query.mockReset();
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "1234567890abcdef");
    vi.stubEnv("LLM_PROVIDER", "mistral");
    vi.stubEnv("STT_PROVIDER", "groq");
    mocks.query.mockResolvedValue({ count: 160, error: null });
  });

  it("reports deployment metadata and product count without secrets", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      status: "ok",
      environment: "preview",
      commit_sha: "1234567",
      llm_provider: "mistral",
      stt_provider: "groq",
      products_loaded: 160,
      supabase_reachable: true,
    });
    expect(JSON.stringify(body)).not.toContain("KEY");
  });

  it("returns a degraded status when Supabase is unreachable", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.query.mockResolvedValue({
      count: null,
      error: { message: "Database unavailable" },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.supabase_reachable).toBe(false);
    expect(body.products_loaded).toBeNull();
    logError.mockRestore();
  });
});
