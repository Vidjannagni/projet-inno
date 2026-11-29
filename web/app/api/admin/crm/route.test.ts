import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({ select: () => ({ eq: () => ({ single: mocks.profileSingle }) }) }),
    rpc: mocks.rpc,
  }),
}));

import { POST } from "./route";

describe("POST /api/admin/crm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000001" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({ data: { role: "admin" }, error: null });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("uses the audited hierarchy assignment function", async () => {
    const response = await POST(
      new Request("http://localhost/api/admin/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "profile.assign",
          msr_id: "20000000-0000-4000-8000-000000000001",
          manager_id: "30000000-0000-4000-8000-000000000001",
          territory_id: "40000000-0000-4000-8000-000000000001",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("admin_assign_msr_hierarchy", {
      target_msr_id: "20000000-0000-4000-8000-000000000001",
      target_manager_id: "30000000-0000-4000-8000-000000000001",
      target_territory_id: "40000000-0000-4000-8000-000000000001",
    });
  });

  it("rejects non-admin users", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "marketing" }, error: null });
    const response = await POST(
      new Request("http://localhost/api/admin/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "territory.delete", id: "40000000-0000-4000-8000-000000000001" }),
      }),
    );
    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
