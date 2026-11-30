import { describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";

const mocks = vi.hoisted(() => ({
  portfolioFilters: [] as [string, string][],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "10000000-0000-4000-8000-000000000001" } } }),
    },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { role: "msr", full_name: "Délégué Exemple", region: "Casablanca" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "msr_doctors") {
        const query = {
          select: () => query,
          eq: (column: string, value: string) => {
            mocks.portfolioFilters.push([column, value]);
            return query;
          },
          then: (resolve: (result: unknown) => unknown) =>
            Promise.resolve({
              data: [{
                visit_frequency_days: 30,
                doctor: {
                  id: "20000000-0000-4000-8000-000000000001",
                  full_name: "Dr Exemple 01",
                  specialty: "cardiologie",
                  city: "Casablanca",
                  priority: "A",
                  is_active: true,
                },
              }],
              error: null,
            }).then(resolve),
        };
        return query;
      }
      if (table === "feedbacks") {
        const query = {
          select: () => query,
          eq: () => query,
          in: () => query,
          order: async () => ({ data: [], error: null }),
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import HomePage from "./page";
import { DoctorPortfolio } from "./doctor-portfolio";

describe("MSR home", () => {
  it("loads and displays only the authenticated MSR's portfolio", async () => {
    mocks.portfolioFilters = [];
    const page = await HomePage();
    const children = page.props.children as unknown[];
    const portfolioElement = children.find(
      (child) => isValidElement(child) && child.type === DoctorPortfolio,
    );

    expect(mocks.portfolioFilters).toContainEqual([
      "msr_id",
      "10000000-0000-4000-8000-000000000001",
    ]);
    expect(portfolioElement).toBeTruthy();
    expect((portfolioElement as React.ReactElement<{ doctors: { id: string }[] }>).props.doctors.map((doctor) => doctor.id))
      .toEqual(["20000000-0000-4000-8000-000000000001"]);
  });
});
