import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "10000000-0000-4000-8000-000000000001" } } }),
    },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({ eq: () => ({ single: async () => ({ data: { role: "msr" }, error: null }) }) }),
        };
      }
      if (table === "doctors") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import DoctorPage from "./page";

describe("MSR doctor route", () => {
  it("returns not-found when RLS hides a doctor outside the MSR portfolio", async () => {
    await expect(
      DoctorPage({ params: Promise.resolve({ id: "20000000-0000-4000-8000-000000000099" }) }),
    ).rejects.toThrow("NOT_FOUND");
  });
});
