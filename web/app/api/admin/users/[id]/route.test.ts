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

describe("PATCH /api/admin/users/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000005" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({ data: { role: "admin" }, error: null });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("delegates profile changes to the admin-only database function", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/admin/users/id", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Camille Martin",
          role: "msr",
          region: "Normandie",
          managerId: "10000000-0000-4000-8000-000000000002",
        }),
      }),
      { params: Promise.resolve({ id: "10000000-0000-4000-8000-000000000001" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("admin_update_profile", {
      target_user_id: "10000000-0000-4000-8000-000000000001",
      target_full_name: "Camille Martin",
      target_role: "msr",
      target_region: "Normandie",
      target_manager_id: "10000000-0000-4000-8000-000000000002",
    });
  });

  it("rejects a non-admin account", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "marketing" }, error: null });
    const response = await PATCH(
      new Request("http://localhost/api/admin/users/id", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Louise", role: "marketing" }),
      }),
      { params: Promise.resolve({ id: "10000000-0000-4000-8000-000000000003" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
