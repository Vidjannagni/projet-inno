import { z } from "zod";

export const FeedbackInputSchema = z.object({
  text: z.string().max(8000).default(""),
  doctor_id: z.string().uuid().optional().or(z.literal("")),
  photo_privacy_confirmed: z.literal("true").optional(),
});

export function isPhotoUploadAllowed(imageCount: number, confirmation: string | undefined) {
  return imageCount === 0 || confirmation === "true";
}
