import { z } from "zod";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";

/**
 * Customer reviews: what a review is, who may write one, and how its text is
 * cleaned. Pure logic, no I/O.
 */

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_BODY_MAX = 1000;

/** At most this many reviews written or edited by one customer in an hour (spam limit). */
export const REVIEWS_PER_HOUR = 5;
/** A customer can't change the same review again within this many seconds. */
export const REVIEW_EDIT_COOLDOWN_SECONDS = 60;
/** Approved reviews shown on the product page (the newest first). */
export const STORE_REVIEWS_SHOWN = 24;

// Control and bidi-override characters, except newline (ZWNJ U+200C stays: Persian needs it).
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F​‎‏‪-‮⁦-⁩﻿]/g;
const TAGS = /<\/?[a-z!][^>]*>/gi;
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|ir|net|org|info|xyz|me|io|co|app|site|online|shop|store)\b|t\.me\/|@[a-z0-9_]{4,})/i;

/**
 * The comment as it is stored: plain text only. HTML tags are removed and any
 * angle bracket left is dropped (the database refuses them too), control and
 * direction-override characters go, Persian letters are fixed, spaces are
 * collapsed and at most one empty line is kept between paragraphs.
 */
export function cleanReviewBody(input: string): string {
  const lines = input
    .replace(/\r\n?/g, "\n")
    .replace(TAGS, " ")
    .replace(/[<>]/g, "")
    .replace(CONTROL, "")
    .split("\n")
    .map((line) => normalizeForStorage(line));
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when the text carries a web address, a Telegram link or an @handle (spam). */
export function hasLink(text: string): boolean {
  return LINK.test(text);
}

export const reviewInputSchema = z.object({
  rating: z
    .string()
    .transform((v) => Number(toEnDigits(v.trim())))
    .pipe(z.number("invalid_rating").int("invalid_rating").min(1, "invalid_rating").max(5, "invalid_rating")),
  body: z
    .string()
    .max(REVIEW_BODY_MAX * 2, "body_too_long")
    .transform(cleanReviewBody)
    .pipe(
      z
        .string()
        .max(REVIEW_BODY_MAX, "body_too_long")
        .refine((v) => !hasLink(v), "no_links"),
    )
    .transform((v) => (v === "" ? null : v)),
});

export type ReviewInput = z.input<typeof reviewInputSchema>;

/** Why a signed-in customer can't write a review yet (null = they can). */
export function reviewBlocker(profile: { firstName: string | null; lastName: string | null } | null, phone: string | null): "no_phone" | "incomplete_profile" | null {
  if (!phone) return "no_phone";
  if (!profile?.firstName?.trim() || !profile.lastName?.trim()) return "incomplete_profile";
  return null;
}

/** The full name kept with the review, shown to moderators. */
export const authorFullName = (p: { firstName: string; lastName: string }): string => `${p.firstName.trim()} ${p.lastName.trim()}`.slice(0, 170);

/**
 * How the store shows a reviewer: the first name and the first letter of the
 * last name ("سوگند س." / "Sara K."), so a customer's full name is never public.
 */
export function publicAuthorName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  const last = parts[parts.length - 1]!;
  return `${parts.slice(0, -1).join(" ")} ${Array.from(last)[0]}.`;
}

/** Average rating rounded to one decimal place (0 when there are none). */
export function averageRating(count: number, total: number): number {
  if (count <= 0) return 0;
  return Math.round((total / count) * 10) / 10;
}

/** Whether a customer's submission is allowed right now (spam limits). */
export function rateLimitOutcome(input: { recentCount: number; ownLastUpdate: Date | null; now: Date }): "ok" | "rate_limited" {
  if (input.recentCount >= REVIEWS_PER_HOUR) return "rate_limited";
  if (input.ownLastUpdate && input.now.getTime() - input.ownLastUpdate.getTime() < REVIEW_EDIT_COOLDOWN_SECONDS * 1000) return "rate_limited";
  return "ok";
}
