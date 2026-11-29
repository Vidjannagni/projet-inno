import { beforeEach, describe, expect, it, vi } from "vitest";
import { getReviewReasons, processFeedback, StructureSchema } from "./pipeline";
import type { CatalogueProduct } from "./product-matcher";
import { mockVisionResult } from "./vision";

const catalogue: CatalogueProduct[] = [
  {
    id: "product-atarax",
    brand: "ATARAX",
    segment_id: "segment-allergologie",
    segment: "Allergologie",
    form_hint: "comprimé/gélule",
  },
  {
    id: "product-coq-pediatrie",
    brand: "COQ PARACETAMOL",
    segment_id: "segment-pediatrie",
    segment: "Pédiatrie",
    form_hint: "comprimé/gélule",
  },
  {
    id: "product-coq-pneumologie",
    brand: "COQ PARACETAMOL",
    segment_id: "segment-pneumologie",
    segment: "Pneumologie",
    form_hint: "comprimé/gélule",
  },
];

describe("processFeedback", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("LLM_PROVIDER", "mock");
    vi.stubEnv("REVIEW_CONFIDENCE_THRESHOLD", "0.7");
    vi.stubEnv("PRODUCT_MATCH_THRESHOLD", "0.8");
  });

  it("validates the structured schema, matches the product and flags rule-detected events", async () => {
    const result = await processFeedback({
      text: "Le cardiologue rapporte une petite nausée après la prise d’ATARAX.",
      source: "text",
      catalogue,
    });

    expect(
      StructureSchema.safeParse({
        product: "ATARAX",
        doctor_specialty: "cardiologie",
        objection_or_need: "Nausée après la prise",
        competitor_mentioned: null,
        sentiment: "négatif",
        categories: ["tolerance_securite"],
        adverse_event: true,
        adverse_event_excerpt: "petite nausée",
        confidence: 0.86,
      }).success,
    ).toBe(true);
    expect(
      StructureSchema.safeParse({
        product: null,
        doctor_specialty: null,
        objection_or_need: null,
        competitor_mentioned: null,
        sentiment: "neutre",
        categories: [],
        adverse_event: false,
        adverse_event_excerpt: null,
        confidence: 1.2,
      }).success,
    ).toBe(false);
    expect(result.product_id).toBe("product-atarax");
    expect(result.segment_id).toBe("segment-allergologie");
    expect(result.adverse_event).toBe(true);
    expect(result.review_reasons).toEqual([]);
  });

  it("flags an ambiguous brand and leaves its product and segment unset", async () => {
    const result = await processFeedback({
      text: "COQ PARACETAMOL est demandé par le médecin.",
      source: "text",
      catalogue,
    });

    expect(result.product_id).toBeNull();
    expect(result.segment_id).toBeNull();
    expect(result.product_label_ai).toBe("COQ PARACETAMOL");
    expect(result.review_reasons).toContain("product_ambiguous");
  });

  it("allows unrelated feedback without forcing a product match", async () => {
    const result = await processFeedback({
      text: "Le médecin demande une prochaine rencontre au cabinet.",
      source: "text",
      catalogue,
    });
    expect(result.product_id).toBeNull();
    expect(result.review_reasons).not.toContain("product_unmatched");
  });

  it("uses the selected doctor's specialty and context instead of extracting it from text", async () => {
    const result = await processFeedback({
      text: "Dr Exemple 01 dit que Mme Benali apprécie ATARAX.",
      source: "text",
      catalogue,
      doctorContext: {
        full_name: "Dr Exemple 01",
        specialty: "cardiologie",
        city: "Casablanca",
      },
    });

    expect(result.doctor_specialty).toBe("cardiologie");
    expect(result.raw_text_anonymized).toContain("Dr Exemple 01");
    expect(result.raw_text_anonymized).not.toContain("Benali");
  });

  it("flags missing products only when the text clearly refers to medicine", async () => {
    const result = await processFeedback({
      text: "Le médecin cite le concurrent Doliprane comme alternative.",
      source: "text",
      catalogue,
    });
    expect(result.product_id).toBeNull();
    expect(result.competitor_mentioned).toBe("Doliprane");
    expect(result.review_reasons).toContain("product_unmatched");
  });

  it("matches the product extracted from a posology photo", async () => {
    const extraction = mockVisionResult("posology");
    const result = await processFeedback({
      text: "Le médecin a partagé cette brochure.",
      source: "mixed",
      catalogue: [...catalogue, {
        id: "product-zyrtec",
        brand: "ZYRTEC",
        segment_id: "segment-allergologie",
        segment: "Allergologie",
        form_hint: "comprimé",
      }],
      documentExtraction: extraction,
      doctorContext: {
        full_name: "Dr Exemple 01",
        specialty: "cardiologie",
        city: "Casablanca",
      },
    });

    expect(result.product_id).toBe("product-atarax");
    expect(result.document_extraction?.product_name).toBe("ATARAX");
    expect(result.raw_text_anonymized).toContain("ATARAX");
    expect(result.doctor_specialty).toBe("cardiologie");
  });

  it("stores an unknown document product as a competitor with manufacturer", async () => {
    const result = await processFeedback({
      text: "Le médecin présente cette brochure concurrente.",
      source: "photo",
      catalogue,
      documentExtraction: mockVisionResult("competitor"),
    });

    expect(result.product_id).toBeNull();
    expect(result.competitor_mentioned).toBe("EXEMPLEX (Laboratoire Exemple)");
  });

  it("flags an unreadable document without blocking its feedback", async () => {
    const result = await processFeedback({
      text: "",
      source: "photo",
      catalogue,
      documentExtraction: mockVisionResult("unreadable"),
    });

    expect(result.needs_review).toBe(true);
    expect(result.review_reasons).toContain("document_unreadable");
    expect(result.document_extraction?.document_type).toBe("illisible");
  });

  it("anonymizes patient identities in extracted document text before storage", async () => {
    const extraction = mockVisionResult("posology");
    extraction.extracted_text_excerpt = "ATARAX pour Mme Alaoui, nausées rapportées.";
    const result = await processFeedback({
      text: "",
      source: "photo",
      catalogue,
      documentExtraction: extraction,
    });

    expect(result.document_extraction?.extracted_text_excerpt).toContain("[PERSONNE]");
    expect(result.document_extraction?.extracted_text_excerpt).not.toContain("Alaoui");
    expect(result.raw_text_anonymized).toContain("ATARAX");
    expect(result.raw_text_anonymized).not.toContain("Alaoui");
  });
});

describe("getReviewReasons", () => {
  const baseline = {
    confidence: 0.9,
    confidenceThreshold: 0.7,
    productMatchScore: 0.95,
    productMatchThreshold: 0.8,
    productAmbiguous: false,
    productMatched: true,
    medicineReference: true,
    categoryCount: 1,
  };

  it("flags low confidence, weak/unmatched and ambiguous products, and missing categories", () => {
    expect(getReviewReasons({ ...baseline, confidence: 0.69 })).toEqual([
      "low_confidence",
    ]);
    expect(
      getReviewReasons({ ...baseline, productMatchScore: 0.75 }),
    ).toContain("product_unmatched");
    expect(
      getReviewReasons({ ...baseline, productMatched: false, productMatchScore: null }),
    ).toContain("product_unmatched");
    expect(getReviewReasons({ ...baseline, productAmbiguous: true })).toContain(
      "product_ambiguous",
    );
    expect(getReviewReasons({ ...baseline, categoryCount: 0 })).toContain("no_category");
  });

  it("does not flag an absent product when the feedback does not refer to medicine", () => {
    expect(
      getReviewReasons({
        ...baseline,
        productMatched: false,
        productMatchScore: null,
        medicineReference: false,
      }),
    ).toEqual([]);
  });
});
