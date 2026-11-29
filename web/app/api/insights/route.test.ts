import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  feedbackRows: [] as Record<string, unknown>[],
  productSingle: vi.fn(),
  categorySingle: vi.fn(),
  summarySingle: vi.fn(),
  insertedSummary: undefined as Record<string, unknown> | undefined,
  fetch: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({ eq: () => ({ single: mocks.profileSingle }) }),
        };
      }
      if (table === "products") {
        return { select: () => ({ eq: () => ({ single: mocks.productSingle }) }) };
      }
      if (table === "categories") {
        return { select: () => ({ eq: () => ({ single: mocks.categorySingle }) }) };
      }
      if (table === "feedbacks") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn(() => query),
          gte: vi.fn(() => query),
          lt: vi.fn(() => query),
          order: vi.fn(() => query),
          limit: vi.fn(() => query),
          then: (resolve: (result: { data: Record<string, unknown>[]; error: null }) => unknown) =>
            Promise.resolve({ data: mocks.feedbackRows, error: null }).then(resolve),
        };
        return query;
      }
      return {
        insert: (row: Record<string, unknown>) => {
          mocks.insertedSummary = row;
          return {
            select: () => ({
              single: mocks.summarySingle,
            }),
          };
        },
      };
    },
  }),
}));

import { POST } from "./route";

describe("POST /api/insights", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    vi.stubEnv("AI_SERVICE_URL", "http://ai-service:8000");
    mocks.insertedSummary = undefined;
    mocks.feedbackRows = [
      {
        raw_text_anonymized: "Le prix est jugé élevé.",
        product: { name: "Cardioval" },
        sentiment: "négatif",
        competitor_mentioned: null,
        feedback_categories: [{ categories: { slug: "prix" } }],
      },
    ];
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000003" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({ data: { role: "manager" }, error: null });
    mocks.summarySingle.mockResolvedValue({
      data: { id: "60000000-0000-4000-8000-000000000001", created_at: "2026-01-31T12:00:00Z" },
      error: null,
    });
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          summary: "Le prix est le principal frein cité.",
          top_objections: ["Prix"],
          needs: [],
          competitors_cited: [],
          sentiment_trend: "Tendance négative.",
        }),
        { status: 200 },
      ),
    );
  });

  it("synthesizes anonymized team feedback and persists the scoped result", async () => {
    const response = await POST(
      new Request("http://localhost/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: "2026-01-01", to: "2026-01-31" }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    const [, options] = mocks.fetch.mock.calls[0] as [
      string,
      { body: string },
    ];
    const aiPayload = JSON.parse(options.body) as {
      feedbacks: { text: string; product: string | null }[];
    };
    expect(aiPayload.feedbacks[0].text).toBe("Le prix est jugé élevé.");
    expect(aiPayload.feedbacks[0].product).toBe("Cardioval");
    expect(mocks.insertedSummary).toMatchObject({
      period_start: "2026-01-01",
      period_end: "2026-01-31",
      created_by: "10000000-0000-4000-8000-000000000003",
    });
    expect(mocks.insertedSummary?.text).toContain("Le prix est le principal frein cité.");
  });

  it("rejects MSR users before querying feedback or calling AI", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "msr" }, error: null });
    const response = await POST(
      new Request("http://localhost/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: "2026-01-01", to: "2026-01-31" }),
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.insertedSummary).toBeUndefined();
  });

  it("rejects a non-object request body", async () => {
    const response = await POST(
      new Request("http://localhost/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "null",
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
