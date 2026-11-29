import { describe, expect, it } from "vitest";
import { matchProductCandidates, type CatalogueProduct } from "./product-matcher";

function product(brand: string, segment: string, id = `${segment}-${brand}`): CatalogueProduct {
  return {
    id,
    brand,
    segment_id: `segment-${segment}`,
    segment,
    form_hint: "comprimé/gélule",
  };
}

describe("matchProductCandidates", () => {
  const catalogue = [
    product("AZILIDE", "Antibiotique"),
    product("AZILID", "Antibiotique"),
    product("ISOLONE", "Rhumatologie"),
    product("ISONE", "Rhumatologie"),
    product("ZYRTEC", "Allergologie"),
    product("COQ PARACETAMOL", "Pédiatrie"),
    product("COQ PARACETAMOL", "Pneumologie", "pneumologie-coq"),
  ];

  it.each([
    ["Le médecin prescrit AZILIDE.", "AZILIDE"],
    ["Le médecin poursuit ISOLONE.", "ISOLONE"],
    ["Le patient cite Zirtek.", "ZYRTEC"],
  ])("matches the intended brand in %s", (text, expected) => {
    const result = matchProductCandidates(text, catalogue);
    expect(result.best?.brand).toBe(expected);
    expect(result.best?.score).toBeGreaterThanOrEqual(0.8);
  });

  it("marks COQ PARACETAMOL ambiguous when the segment cannot be inferred", () => {
    const result = matchProductCandidates("COQ PARACETAMOL est disponible.", catalogue);
    expect(result.ambiguous).toBe(true);
    expect(result.candidates.filter((candidate) => candidate.brand === "COQ PARACETAMOL"))
      .toHaveLength(2);
  });

  it("does not force a competitor brand onto a catalogue product", () => {
    const result = matchProductCandidates(
      "Le médecin cite le concurrent Doliprane.",
      catalogue,
    );
    expect(result.plausibleCandidates).toHaveLength(0);
    expect(result.best).toBeNull();
  });

  it("returns both easily confused brands in ranked candidates", () => {
    const result = matchProductCandidates("AZILID", catalogue);
    expect(result.candidates.slice(0, 2).map((candidate) => candidate.brand)).toContain("AZILID");
    expect(result.candidates.slice(0, 2).map((candidate) => candidate.brand)).toContain("AZILIDE");
  });

  it("keeps ISOLONE and ISONE as distinct catalogue candidates", () => {
    const result = matchProductCandidates("ISONE", catalogue);
    expect(result.best?.brand).toBe("ISONE");
    expect(result.candidates.slice(0, 2).map((candidate) => candidate.brand)).toContain("ISOLONE");
  });
});
