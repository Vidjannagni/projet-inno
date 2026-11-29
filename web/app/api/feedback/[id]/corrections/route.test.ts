import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      select: () => ({
        eq: () => ({ single: mocks.profileSingle }),
      }),
    }),
    rpc: mocks.rpc,
  }),
}));

import { PATCH } from "./route";

describe("PATCH /api/feedback/:id/corrections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000003" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({
      data: { role: "marketing" },
      error: null,
    });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("sends all field corrections through the atomic database function", async () => {
    const corrections = {
      sentiment: "positif",
      categories: ["efficacite"],
      needs_review: false,
    };
    const response = await PATCH(
      new Request("http://localhost/api/feedback/id/corrections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ corrections }),
      }),
      { params: Promise.resolve({ id: "40000000-0000-4000-8000-000000000001" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("correct_feedback", {
      target_feedback_id: "40000000-0000-4000-8000-000000000001",
      corrections,
    });
  });

  it("rejects a manager from correcting feedback", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "manager" }, error: null });
    const response = await PATCH(
      new Request("http://localhost/api/feedback/id/corrections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ corrections: { sentiment: "positif" } }),
      }),
      { params: Promise.resolve({ id: "40000000-0000-4000-8000-000000000001" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
