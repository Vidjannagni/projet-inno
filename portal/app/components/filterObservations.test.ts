import { describe, expect, it } from "vitest";
import { filterObservations } from "./filterObservations";

const observations = [
  {
    id: "1",
    raw_text_anonymized: "Un concurrent propose une formation.",
    product_label_ai: null,
    competitor_mentioned: "Concurrent A",
    doctor: { full_name: "Dr Exemple" },
    feedback_categories: [{ categories: { slug: "concurrence" } }],
  },
  {
    id: "2",
    raw_text_anonymized: "Retour sur un produit.",
    product_label_ai: "Produit Sothema",
    competitor_mentioned: null,
    doctor: null,
    feedback_categories: [{ categories: { slug: "produit_sothema" } }],
  },
];

describe("filterObservations", () => {
  it("searches anonymized text, competitor, product, and doctor names", () => {
    expect(filterObservations(observations, "  FORMATION ", "").map(({ id }) => id)).toEqual(["1"]);
    expect(filterObservations(observations, "produit sothema", "").map(({ id }) => id)).toEqual(["2"]);
  });

  it("combines category and search filters and returns all rows for empty filters", () => {
    expect(filterObservations(observations, "concurrent", "produit_sothema")).toEqual([]);
    expect(filterObservations(observations, "", "concurrence").map(({ id }) => id)).toEqual(["1"]);
    expect(filterObservations(observations, "  ", "").map(({ id }) => id)).toEqual(["1", "2"]);
  });
});
