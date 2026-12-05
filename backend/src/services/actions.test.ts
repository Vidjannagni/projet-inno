import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateDecisionActions } from "./actions";

describe("generateDecisionActions", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("LLM_PROVIDER", "mock");
  });

  it("creates a competitive response linked to the exact source observation", async () => {
    const actions = await generateDecisionActions([{
      id: "observation-1",
      created_at: "2026-12-05T12:00:00.000Z",
      raw_text_anonymized: "Un concurrent propose une formation à un médecin.",
      doctor_id: "doctor-1",
      categories: ["concurrence"],
      competitor_mentioned: null,
      adverse_event: false,
    }]);

    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      priority: "haute",
      source_observation_ids: ["observation-1"],
      sources: [{ id: "observation-1", doctor_id: "doctor-1" }],
    });
    expect(actions[0].action).toContain("formation");
  });

  it("does not produce actions without an actionable signal", async () => {
    const actions = await generateDecisionActions([{
      id: "observation-2",
      created_at: "2026-12-05T12:00:00.000Z",
      raw_text_anonymized: "Rencontre de suivi.",
      doctor_id: null,
      categories: ["autre"],
      competitor_mentioned: null,
      adverse_event: false,
    }]);
    expect(actions).toEqual([]);
  });
});
