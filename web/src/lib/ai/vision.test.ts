import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractDocument,
  mockVisionResult,
  VisionExtractionSchema,
} from "./vision";

describe("VisionExtractionSchema", () => {
  it("accepts a complete extraction and rejects extra or invalid fields", () => {
    const extraction = mockVisionResult("posology");
    expect(VisionExtractionSchema.safeParse(extraction).success).toBe(true);
    expect(
      VisionExtractionSchema.safeParse({
        ...extraction,
        patient_name: "Donnée interdite",
      }).success,
    ).toBe(false);
    expect(
      VisionExtractionSchema.safeParse({ ...extraction, legibility: 1.1 }).success,
    ).toBe(false);
  });

  it("provides deterministic fictional mock fixtures", async () => {
    vi.stubEnv("VISION_PROVIDER", "mock");
    for (const fixture of ["posology", "competitor", "unreadable"]) {
      vi.stubEnv("VISION_MOCK_FIXTURE", fixture);
      const result = await extractDocument(
        [{ mimeType: "image/jpeg", base64: "ZmljdGlvbmFs" }],
        { catalogueBrands: ["ATARAX"] },
      );
      expect(VisionExtractionSchema.safeParse(result).success).toBe(true);
      expect(result.document_type).toBe(
        fixture === "posology"
          ? "posologie"
          : fixture === "competitor"
            ? "brochure"
            : "illisible",
      );
    }
  });

  it("retries once when the provider returns invalid JSON", async () => {
    const extraction = mockVisionResult("posology");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: "{invalid json" } }] }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(extraction) } }] }),
          { status: 200 },
        ),
      );
    vi.stubEnv("VISION_PROVIDER", "openai");
    vi.stubEnv("VISION_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      extractDocument(
        [{ mimeType: "image/jpeg", base64: "ZmljdGlvbmFs" }],
        { catalogueBrands: ["ATARAX"] },
      ),
    ).resolves.toEqual(extraction);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
