import { describe, expect, it } from "vitest";
import { FeedbackInputSchema, isPhotoUploadAllowed } from "./feedback-input";

describe("photo privacy confirmation", () => {
  it("allows non-photo observations without an attestation", () => {
    const parsed = FeedbackInputSchema.safeParse({ text: "Observation vocale" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(isPhotoUploadAllowed(0, parsed.data.photo_privacy_confirmed)).toBe(true);
  });

  it("requires the explicit attestation whenever a photo is attached", () => {
    const missingConfirmation = FeedbackInputSchema.safeParse({ text: "", photo_privacy_confirmed: undefined });
    const confirmed = FeedbackInputSchema.safeParse({ text: "", photo_privacy_confirmed: "true" });

    expect(missingConfirmation.success).toBe(true);
    expect(confirmed.success).toBe(true);
    if (missingConfirmation.success) {
      expect(isPhotoUploadAllowed(1, missingConfirmation.data.photo_privacy_confirmed)).toBe(false);
    }
    if (confirmed.success) {
      expect(isPhotoUploadAllowed(1, confirmed.data.photo_privacy_confirmed)).toBe(true);
    }
    expect(FeedbackInputSchema.safeParse({ photo_privacy_confirmed: "false" }).success).toBe(false);
  });
});
