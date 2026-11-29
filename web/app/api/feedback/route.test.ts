import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  getUser: vi.fn(),
  profileSingle: vi.fn(),
  processFeedback: vi.fn(),
  transcribeAudio: vi.fn(),
  extractDocument: vi.fn(),
  callbacks: [] as (() => Promise<void>)[],
  insertedFeedback: undefined as Record<string, unknown> | undefined,
  portfolioDoctor: null as Record<string, unknown> | null,
  updates: [] as Record<string, unknown>[],
  categories: [] as Record<string, unknown>[],
  alerts: [] as Record<string, unknown>[],
  alertDeleteCalls: 0,
  failCompletionUpdate: false,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: mocks.after };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      select: () => ({
        eq: () => ({ single: mocks.profileSingle }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminMock(),
}));

vi.mock("@/lib/ai/pipeline", () => ({
  processFeedback: mocks.processFeedback,
}));

vi.mock("@/lib/ai/transcribe", () => ({
  transcribeAudio: mocks.transcribeAudio,
}));

vi.mock("@/lib/ai/vision", () => ({
  extractDocument: mocks.extractDocument,
}));

import { POST } from "./route";

const feedbackId = "40000000-0000-4000-8000-000000000001";

function resolvedQuery(data: unknown = null, error: { message: string } | null = null) {
  const result = { data, error };
  const builder = {
    select: () => builder,
    eq: () => builder,
    then: (resolve: (value: typeof result) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

function createAdminMock() {
  return {
    from: (table: string) => {
      if (table === "products") {
        return {
          select: () =>
            resolvedQuery([
              {
                id: "product-id",
                brand: "ZYRTEC",
                segment_id: "segment-id",
                form_hint: "comprimé",
                presentations: [],
                therapeutic_segments: { name: "Allergologie" },
              },
            ]),
        };
      }
      if (table === "categories") {
        return { select: () => resolvedQuery([{ id: "category-id", slug: "efficacite" }]) };
      }
      if (table === "msr_doctors") {
        const builder = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: mocks.portfolioDoctor, error: null }),
        };
        return builder;
      }
      if (table === "feedbacks") {
        return {
          insert: (feedback: Record<string, unknown>) => {
            mocks.insertedFeedback = feedback;
            return {
              select: () => ({
                single: async () => ({ data: { id: feedbackId }, error: null }),
              }),
            };
          },
          update: (values: Record<string, unknown>) => {
            mocks.updates.push(values);
            return mocks.failCompletionUpdate && values.processing_status === "completed"
              ? resolvedQuery(null, { message: "Completion update failed" })
              : resolvedQuery();
          },
        };
      }
      if (table === "feedback_categories") {
        return {
          insert: (rows: Record<string, unknown>[]) => {
            mocks.categories.push(...rows);
            return resolvedQuery();
          },
          delete: () => resolvedQuery(),
        };
      }
      if (table === "alerts") {
        return {
          insert: (alert: Record<string, unknown>) => {
            mocks.alerts.push(alert);
            return resolvedQuery();
          },
          delete: () => {
            mocks.alertDeleteCalls += 1;
            return resolvedQuery();
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
}

describe("POST /api/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.callbacks = [];
    mocks.insertedFeedback = undefined;
    mocks.portfolioDoctor = null;
    mocks.updates = [];
    mocks.categories = [];
    mocks.alerts = [];
    mocks.alertDeleteCalls = 0;
    mocks.failCompletionUpdate = false;
    mocks.after.mockImplementation((callback: () => Promise<void>) => {
      mocks.callbacks.push(callback);
    });
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "10000000-0000-4000-8000-000000000001" } },
      error: null,
    });
    mocks.profileSingle.mockResolvedValue({
      data: {
        id: "10000000-0000-4000-8000-000000000001",
        role: "msr",
        region: "Île-de-France",
      },
      error: null,
    });
    mocks.processFeedback.mockResolvedValue({
      source: "text",
      raw_text_anonymized: "Le médecin apprécie ZYRTEC.",
      transcript_duration_s: null,
      product_id: "product-id",
      product_label_ai: "ZYRTEC",
      segment_id: "segment-id",
      product_match_score: 1,
      review_reasons: [],
      doctor_specialty: "allergologie",
      objection_or_need: "Amélioration rapportée",
      competitor_mentioned: null,
      sentiment: "positif",
      categories: ["efficacite"],
      adverse_event: false,
      adverse_event_excerpt: null,
      confidence: 0.95,
      needs_review: false,
      document_extraction: null,
    });
    mocks.transcribeAudio.mockResolvedValue({
      text: "Le médecin rapporte une amélioration.",
      durationSeconds: 30,
    });
    mocks.extractDocument.mockResolvedValue({
      document_type: "posologie",
      product_name: "ZYRTEC",
      active_ingredient: "cétirizine",
      dosage_forms_and_strengths: ["comprimé 10 mg"],
      indications: [],
      contraindications_warnings: [],
      posology_summary: null,
      manufacturer: "Sothema",
      key_claims: [],
      is_competitor_product: false,
      language: "français",
      legibility: 0.9,
      extracted_text_excerpt: "ZYRTEC, comprimé 10 mg",
    });
    vi.stubEnv("STORE_IMAGES", "false");
  });

  it("creates a pending row and responds before AI processing", async () => {
    const body = new FormData();
    body.set("text", "Le patient signale une réaction inattendue.");

    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        body,
      }),
    );

    expect(response.status).toBe(202);
    expect(mocks.insertedFeedback).toEqual({
      msr_id: "10000000-0000-4000-8000-000000000001",
      source: "text",
      raw_text_anonymized: "",
      region: "Île-de-France",
      doctor_id: null,
      processing_status: "pending",
    });
    expect(mocks.insertedFeedback).not.toHaveProperty("text");
    expect(mocks.after).toHaveBeenCalledOnce();
    expect(mocks.processFeedback).not.toHaveBeenCalled();

    await mocks.callbacks[0]();

    expect(mocks.processFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Le patient signale une réaction inattendue.",
        source: "text",
        catalogue: [expect.objectContaining({ brand: "ZYRTEC", segment: "Allergologie" })],
      }),
    );
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ raw_text_anonymized: "Le médecin apprécie ZYRTEC." }),
    );
    expect(mocks.updates.at(-1)).toEqual({ processing_status: "completed" });
    expect(mocks.categories).toEqual([
      { feedback_id: feedbackId, category_id: "category-id" },
    ]);
  });

  it("accepts an empty submission without a validation step", async () => {
    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        body: new FormData(),
      }),
    );

    expect(response.status).toBe(202);
    expect(mocks.insertedFeedback).toMatchObject({
      source: "text",
      processing_status: "pending",
    });
  });

  it("transcribes voice notes and creates a pharmacovigilance alert", async () => {
    mocks.processFeedback.mockResolvedValue({
      source: "voice",
      raw_text_anonymized: "Le patient rapporte une allergie.",
      transcript_duration_s: null,
      product_id: null,
      product_label_ai: null,
      segment_id: null,
      product_match_score: null,
      review_reasons: ["product_unmatched"],
      doctor_specialty: null,
      objection_or_need: "Allergie rapportée",
      competitor_mentioned: null,
      sentiment: "négatif",
      categories: ["tolerance_securite"],
      adverse_event: true,
      adverse_event_excerpt: "allergie",
      confidence: 0.8,
      needs_review: true,
    });
    const body = new FormData();
    body.set("audio", new File(["voice"], "retour.webm", { type: "audio/webm;codecs=opus" }));

    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );
    expect(response.status).toBe(202);
    await mocks.callbacks[0]();

    expect(mocks.transcribeAudio).toHaveBeenCalledOnce();
    expect(mocks.alerts).toEqual([
      { feedback_id: feedbackId, type: "adverse_event", status: "open" },
    ]);
  });

  it("sets error status when background processing fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.processFeedback.mockRejectedValue(new Error("LLM unavailable"));
    const body = new FormData();
    body.set("text", "Retour");
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );

    expect(response.status).toBe(202);
    await mocks.callbacks[0]();
    expect(mocks.updates.at(-1)).toEqual({ processing_status: "error" });
    logError.mockRestore();
  });

  it("keeps a created pharmacovigilance alert if final feedback completion fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.failCompletionUpdate = true;
    mocks.processFeedback.mockResolvedValue({
      source: "text",
      raw_text_anonymized: "Le patient signale une allergie.",
      transcript_duration_s: null,
      product_id: null,
      product_label_ai: null,
      segment_id: null,
      product_match_score: null,
      review_reasons: ["product_unmatched"],
      doctor_specialty: null,
      objection_or_need: "Allergie rapportée",
      competitor_mentioned: null,
      sentiment: "négatif",
      categories: ["tolerance_securite"],
      adverse_event: true,
      adverse_event_excerpt: "allergie",
      confidence: 0.8,
      needs_review: true,
    });
    const body = new FormData();
    body.set("text", "Retour sur une allergie.");
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );

    expect(response.status).toBe(202);
    await mocks.callbacks[0]();

    expect(mocks.alerts).toEqual([
      { feedback_id: feedbackId, type: "adverse_event", status: "open" },
    ]);
    expect(mocks.alertDeleteCalls).toBe(0);
    expect(mocks.updates.at(-1)).toEqual({ processing_status: "error" });
    logError.mockRestore();
  });

  it("rejects a non-MSR account", async () => {
    mocks.profileSingle.mockResolvedValue({
      data: {
        id: "10000000-0000-4000-8000-000000000002",
        role: "marketing",
        region: "National",
      },
      error: null,
    });
    const body = new FormData();
    body.set("text", "Retour");

    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        body,
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("links a portfolio doctor and passes authoritative doctor context to the pipeline", async () => {
    mocks.portfolioDoctor = {
      doctors: {
        id: "20000000-0000-4000-8000-000000000001",
        full_name: "Dr Exemple 01",
        specialty: "cardiologie",
        city: "Casablanca",
        is_active: true,
      },
    };
    const body = new FormData();
    body.set("doctor_id", "20000000-0000-4000-8000-000000000001");
    body.set("text", "Retour");

    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );

    expect(response.status).toBe(202);
    expect(mocks.insertedFeedback).toMatchObject({
      doctor_id: "20000000-0000-4000-8000-000000000001",
    });
    await mocks.callbacks[0]();
    expect(mocks.processFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        doctorContext: {
          id: "20000000-0000-4000-8000-000000000001",
          full_name: "Dr Exemple 01",
          specialty: "cardiologie",
          city: "Casablanca",
        },
      }),
    );
  });

  it("rejects a doctor outside the MSR portfolio", async () => {
    const body = new FormData();
    body.set("doctor_id", "20000000-0000-4000-8000-000000000002");
    body.set("text", "Retour");
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );

    expect(response.status).toBe(403);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("rejects malformed doctor identifiers", async () => {
    const body = new FormData();
    body.set("doctor_id", "not-a-uuid");
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );

    expect(response.status).toBe(400);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("rejects oversized audio before creating a feedback row", async () => {
    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        headers: { "content-length": "5000000" },
      }),
    );

    expect(response.status).toBe(413);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("extracts a photo and persists the structured document with the feedback", async () => {
    const extraction = {
      document_type: "posologie" as const,
      product_name: "ZYRTEC",
      active_ingredient: "cétirizine",
      dosage_forms_and_strengths: ["comprimé 10 mg"],
      indications: [],
      contraindications_warnings: [],
      posology_summary: null,
      manufacturer: "Sothema",
      key_claims: [],
      is_competitor_product: false,
      language: "français",
      legibility: 0.9,
      extracted_text_excerpt: "ZYRTEC, comprimé 10 mg",
    };
    mocks.processFeedback.mockResolvedValueOnce({
      source: "mixed",
      raw_text_anonymized: "Le médecin a partagé une brochure ZYRTEC.",
      transcript_duration_s: null,
      product_id: "product-id",
      product_label_ai: "ZYRTEC",
      segment_id: "segment-id",
      product_match_score: 1,
      review_reasons: [],
      doctor_specialty: "allergologie",
      objection_or_need: "Brochure partagée",
      competitor_mentioned: null,
      sentiment: "positif",
      categories: ["demande_information"],
      adverse_event: false,
      adverse_event_excerpt: null,
      confidence: 0.95,
      needs_review: false,
      document_extraction: extraction,
    });
    const body = new FormData();
    body.set("text", "Le médecin a partagé cette brochure.");
    body.append("images", new File(["photo"], "document.jpg", { type: "image/jpeg" }));

    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );
    expect(response.status).toBe(202);
    expect(mocks.insertedFeedback).toMatchObject({ source: "mixed" });
    await mocks.callbacks[0]();

    expect(mocks.extractDocument).toHaveBeenCalledWith(
      [{ mimeType: "image/jpeg", base64: Buffer.from("photo").toString("base64") }],
      expect.objectContaining({ catalogueBrands: ["ZYRTEC"] }),
    );
    expect(mocks.processFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Le médecin a partagé cette brochure.",
        source: "mixed",
        documentExtraction: expect.objectContaining({ product_name: "ZYRTEC" }),
      }),
    );
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({
        document_extraction: expect.objectContaining({ product_name: "ZYRTEC" }),
        document_image_paths: [],
      }),
    );
  });

  it("rejects photos larger than the per-image limit", async () => {
    const body = new FormData();
    body.append(
      "images",
      new File([new Uint8Array(950_001)], "document.jpg", { type: "image/jpeg" }),
    );
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );
    expect(response.status).toBe(413);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("rejects unsupported image MIME types", async () => {
    const body = new FormData();
    body.append("images", new File(["content"], "document.gif", { type: "image/gif" }));
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );
    expect(response.status).toBe(415);
    expect(mocks.insertedFeedback).toBeUndefined();
  });

  it("rejects a photo submission for a doctor outside the MSR portfolio", async () => {
    const body = new FormData();
    body.set("doctor_id", "20000000-0000-4000-8000-000000000002");
    body.append("images", new File(["photo"], "document.jpg", { type: "image/jpeg" }));
    const response = await POST(
      new Request("http://localhost/api/feedback", { method: "POST", body }),
    );
    expect(response.status).toBe(403);
    expect(mocks.insertedFeedback).toBeUndefined();
    expect(mocks.extractDocument).not.toHaveBeenCalled();
  });
});
