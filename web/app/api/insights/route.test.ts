import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  feedbackRows: [] as Record<string, unknown>[],
  productSingle: vi.fn(),
  segmentSingle: vi.fn(),
  categorySingle: vi.fn(),
  summarySingle: vi.fn(),
  insertedSummary: undefined as Record<string, unknown> | undefined,
  completeJson: vi.fn(),
  feedbackFilters: [] as [string, unknown][],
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
      if (table === "therapeutic_segments") {
        return { select: () => ({ eq: () => ({ single: mocks.segmentSingle }) }) };
      }
      if (table === "categories") {
        return { select: () => ({ eq: () => ({ single: mocks.categorySingle }) }) };
      }
      if (table === "feedbacks") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((column: string, value: unknown) => {
            mocks.feedbackFilters.push([column, value]);
            return query;
          }),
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

vi.mock("@/lib/ai/llm", () => ({
  completeJson: mocks.completeJson,
}));

import { POST } from "./route";

describe("POST /api/insights", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertedSummary = undefined;
    mocks.feedbackFilters = [];
    mocks.feedbackRows = [
      {
        raw_text_anonymized: "Le prix est jugé élevé.",
        product: { brand: "Cardioval" },
        sentiment: "négatif",
        competitor_mentioned: null,
        objection_or_need: "Prix élevé",
        feedback_categories: [{ categories: { slug: "prix" } }],
      },
    ];
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000003" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({
      data: { role: "manager", territory_id: "70000000-0000-4000-8000-000000000001" },
      error: null,
    });
    mocks.summarySingle.mockResolvedValue({
      data: { id: "60000000-0000-4000-8000-000000000001", created_at: "2026-01-31T12:00:00Z" },
      error: null,
    });
    mocks.segmentSingle.mockResolvedValue({
      data: { id: "50000000-0000-4000-8000-000000000001", name: "Cardiologie" },
      error: null,
    });
    mocks.completeJson.mockResolvedValue({
      summary: "Le prix est le principal frein cité.",
      top_objections: ["Prix"],
      needs: [],
      competitors_cited: [],
      sentiment_trend: "Tendance négative.",
    });
  });

  it("synthesizes anonymized feedback for a segment and persists the scope", async () => {
    const response = await POST(
      new Request("http://localhost/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "2026-01-01",
          to: "2026-01-31",
          segment: "50000000-0000-4000-8000-000000000001",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.completeJson).toHaveBeenCalledOnce();
    const [prompt] = mocks.completeJson.mock.calls[0] as [string];
    expect(prompt).toContain("Segment : Cardiologie");
    expect(prompt).toContain("Le prix est jugé élevé.");
    expect(mocks.insertedSummary).toMatchObject({
      period_start: "2026-01-01",
      period_end: "2026-01-31",
      segment_id: "50000000-0000-4000-8000-000000000001",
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
    expect(mocks.completeJson).not.toHaveBeenCalled();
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
    expect(mocks.completeJson).not.toHaveBeenCalled();
  });

  it("locks a manager's insight scope to their territory and team", async () => {
    const response = await POST(
      new Request("http://localhost/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "2026-01-01",
          to: "2026-01-31",
          territory: "70000000-0000-4000-8000-000000000099",
          msr: "80000000-0000-4000-8000-000000000001",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.feedbackFilters).toContainEqual([
      "territory_id",
      "70000000-0000-4000-8000-000000000001",
    ]);
    expect(mocks.feedbackFilters).toContainEqual([
      "manager_id",
      "10000000-0000-4000-8000-000000000003",
    ]);
    expect(mocks.feedbackFilters).toContainEqual([
      "msr_id",
      "80000000-0000-4000-8000-000000000001",
    ]);
    expect(mocks.insertedSummary).toMatchObject({
      territory_id: "70000000-0000-4000-8000-000000000001",
      manager_id: "10000000-0000-4000-8000-000000000003",
      msr_id: "80000000-0000-4000-8000-000000000001",
    });
  });
});
