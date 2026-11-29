import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  doctorRows: [] as Record<string, unknown>[],
  upsert: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ single: mocks.profileSingle }) }) };
      }
      if (table === "territories") {
        const query = {
          select: () => query,
          then: (resolve: (result: unknown) => unknown) =>
            Promise.resolve({
              data: [{ id: "20000000-0000-4000-8000-000000000001", name: "Casablanca" }],
              error: null,
            }).then(resolve),
        };
        return query;
      }
      if (table === "doctors") {
        const query = {
          select: () => query,
          in: () => query,
          then: (resolve: (result: unknown) => unknown) =>
            Promise.resolve({ data: mocks.doctorRows, error: null }).then(resolve),
        };
        return {
          select: () => query,
          upsert: mocks.upsert,
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { listUsers: vi.fn() } } }),
}));

import { POST } from "./route";

describe("POST /api/admin/crm/import", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000001" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({ data: { role: "admin" }, error: null });
    mocks.doctorRows = [];
    mocks.upsert.mockResolvedValue({ error: null });
  });

  it("upserts valid fictional doctor rows and reports invalid rows", async () => {
    const response = await POST(
      new Request("http://localhost/api/admin/crm/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "doctors",
          csv: [
            "external_ref,full_name,specialty,city,territory,sector,priority",
            "DEMO-001,Dr Exemple 01,cardiologue,Casablanca,Casablanca,private,A",
            "DEMO-002,Dr Exemple 02,pédiatre,Casablanca,Inconnue,public,B",
          ].join("\n"),
        }),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      created: 1,
      updated: 0,
      rejected: 1,
      rows: [
        { line: 2, status: "created" },
        { line: 3, status: "rejected", reason: expect.any(String) },
      ],
    });
    expect(mocks.upsert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          external_ref: "DEMO-001",
          full_name: "Dr Exemple 01",
          territory_id: "20000000-0000-4000-8000-000000000001",
        }),
      ],
      { onConflict: "external_ref" },
    );
  });

  it("rejects non-admin users", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { role: "marketing" }, error: null });
    const response = await POST(
      new Request("http://localhost/api/admin/crm/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "doctors", csv: "" }),
      }),
    );
    expect(response.status).toBe(403);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
