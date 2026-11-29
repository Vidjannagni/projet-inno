import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  feedbackSingle: vi.fn(),
  insertedFeedback: undefined as Record<string, unknown> | undefined,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: mocks.after };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      select: () => ({
        eq: () => ({ single: mocks.profileSingle }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: (feedback: Record<string, unknown>) => {
        mocks.insertedFeedback = feedback;
        return {
          select: () => ({ single: mocks.feedbackSingle }),
        };
      },
    }),
  }),
}));

import { POST } from "./route";

describe("POST /api/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertedFeedback = undefined;
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000001" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({
      data: {
        id: "10000000-0000-4000-8000-000000000001",
        role: "msr",
        region: "Île-de-France",
      },
      error: null,
    });
    mocks.feedbackSingle.mockResolvedValue({
      data: { id: "40000000-0000-4000-8000-000000000001" },
      error: null,
    });
  });

  it("creates an empty processing record and responds before AI processing", async () => {
    const body = new FormData();
    body.set("text", "Le patient signale une réaction inattendue.");

    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        body,
      }),
    );

    expect(response.status).toBe(202);
    expect(mocks.insertedFeedback).toEqual({
      msr_id: "10000000-0000-4000-8000-000000000001",
      source: "text",
      raw_text_anonymized: "",
      region: "Île-de-France",
      processing_status: "processing",
    });
    expect(mocks.insertedFeedback).not.toHaveProperty("text");
    expect(mocks.after).toHaveBeenCalledOnce();
  });

  it("rejects a non-MSR account", async () => {
    mocks.profileSingle.mockResolvedValue({
      data: {
        id: "10000000-0000-4000-8000-000000000002",
        role: "marketing",
        region: "National",
      },
      error: null,
    });
    const body = new FormData();
    body.set("text", "Retour");

    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        body,
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.insertedFeedback).toBeUndefined();
  });
});
