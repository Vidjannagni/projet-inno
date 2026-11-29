import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  update: vi.fn(),
  alertMaybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: (table: string) =>
      table === "profiles"
        ? {
            select: () => ({
              eq: () => ({ single: mocks.profileSingle }),
            }),
          }
        : { update: mocks.update },
  }),
}));

import { PATCH } from "./route";

describe("PATCH /api/alerts/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000004" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({
      data: { role: "pharmacovigilance" },
      error: null,
    });
    mocks.alertMaybeSingle.mockResolvedValue({
      data: { id: "50000000-0000-4000-8000-000000000001" },
      error: null,
    });
    const select = vi.fn(() => ({ maybeSingle: mocks.alertMaybeSingle }));
    const eqStatus = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqStatus }));
    mocks.update.mockReturnValue({ eq: eqId });
  });

  it("marks an open alert treated as the authenticated PV user", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/alerts/id", { method: "PATCH" }),
      { params: Promise.resolve({ id: "50000000-0000-4000-8000-000000000001" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "treated",
        treated_by: "10000000-0000-4000-8000-000000000004",
      }),
    );
  });

  it("forbids other roles from treating an alert", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "marketing" }, error: null });
    const response = await PATCH(
      new Request("http://localhost/api/alerts/id", { method: "PATCH" }),
      { params: Promise.resolve({ id: "50000000-0000-4000-8000-000000000001" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
