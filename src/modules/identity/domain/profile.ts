import { z } from "zod";
import { normalizeForStorage } from "@/lib/persian-text";

/** What a customer edits about themselves on the account panel. */

const namePart = (error: string) =>
  z
    .string()
    .transform((v) => normalizeForStorage(v).trim())
    .pipe(z.string().min(1, error).max(80, error));

export const GENDERS = ["female", "male"] as const;
export type Gender = (typeof GENDERS)[number];

/** First and last name are required; gender is optional. */
export const profileInputSchema = z.object({
  firstName: namePart("invalid_first_name"),
  lastName: namePart("invalid_last_name"),
  gender: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.enum(GENDERS, "invalid_gender").nullable()),
});

export type ProfileInput = z.input<typeof profileInputSchema>;
export type ProfileData = z.output<typeof profileInputSchema>;

/** The display name kept on the user row (used to prefill checkout): first and last name. */
export const fullName = (p: { firstName: string; lastName: string }): string => [p.firstName, p.lastName].filter(Boolean).join(" ");
