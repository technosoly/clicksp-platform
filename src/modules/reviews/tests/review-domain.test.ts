import { describe, expect, it } from "vitest";
import {
  averageRating,
  cleanReviewBody,
  hasLink,
  publicAuthorName,
  rateLimitOutcome,
  REVIEW_EDIT_COOLDOWN_SECONDS,
  REVIEWS_PER_HOUR,
  reviewBlocker,
  reviewInputSchema,
} from "../domain/review";

describe("review text", () => {
  it("strips HTML and angle brackets, keeps plain text and line breaks", () => {
    expect(cleanReviewBody('<script>alert(1)</script>عالی <b>بود</b>')).toBe("alert(1) عالی بود");
    expect(cleanReviewBody("a < b > c")).toBe("a b c");
    expect(cleanReviewBody("خط اول\r\n\r\n\r\n\r\nخط دوم")).toBe("خط اول\n\nخط دوم");
    expect(cleanReviewBody("  \n  ")).toBe("");
  });

  it("removes control and direction-override characters but keeps ZWNJ", () => {
    expect(cleanReviewBody("می‌خواهم‮\u0007 خوب")).toBe("می‌خواهم خوب");
  });

  it("fixes Arabic letters to Persian", () => {
    expect(cleanReviewBody("كيفيت")).toBe("کیفیت");
  });

  it("spots links and handles", () => {
    for (const spam of ["see https://x.example", "www.shop.ir", "buy at parts.com now", "t.me/channel", "@spam_channel"]) expect(hasLink(spam)).toBe(true);
    for (const fine of ["لنت ترمز ۲.۵ میلی", "قیمت 1.5 میلیون", "fits CG125 well"]) expect(hasLink(fine)).toBe(false);
  });
});

describe("review input", () => {
  it("needs a whole rating from 1 to 5 (Persian digits too)", () => {
    expect(reviewInputSchema.safeParse({ rating: "۴", body: "" }).data).toEqual({ rating: 4, body: null });
    for (const bad of ["0", "6", "3.5", "", "x"]) {
      const r = reviewInputSchema.safeParse({ rating: bad, body: "" });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0]?.message).toBe("invalid_rating");
    }
  });

  it("limits the comment to 1000 characters and refuses links", () => {
    expect(reviewInputSchema.safeParse({ rating: "5", body: "ب".repeat(1000) }).success).toBe(true);
    expect(reviewInputSchema.safeParse({ rating: "5", body: "ب".repeat(1001) }).error?.issues[0]?.message).toBe("body_too_long");
    expect(reviewInputSchema.safeParse({ rating: "5", body: "go to www.spam.ir" }).error?.issues[0]?.message).toBe("no_links");
  });
});

describe("who may review", () => {
  it("needs a phone number and a first and last name", () => {
    expect(reviewBlocker({ firstName: "سارا", lastName: "کریمی" }, "+989121234567")).toBeNull();
    expect(reviewBlocker({ firstName: "سارا", lastName: "کریمی" }, null)).toBe("no_phone");
    expect(reviewBlocker({ firstName: "سارا", lastName: "" }, "+989121234567")).toBe("incomplete_profile");
    expect(reviewBlocker({ firstName: " ", lastName: "کریمی" }, "+989121234567")).toBe("incomplete_profile");
    expect(reviewBlocker(null, "+989121234567")).toBe("incomplete_profile");
  });
});

describe("display", () => {
  it("shows the first name and the last name's first letter", () => {
    expect(publicAuthorName("سارا کریمی")).toBe("سارا ک.");
    expect(publicAuthorName("Sara Jane Karimi")).toBe("Sara Jane K.");
    expect(publicAuthorName("Sara")).toBe("Sara");
  });

  it("averages to one decimal", () => {
    expect(averageRating(0, 0)).toBe(0);
    expect(averageRating(3, 13)).toBe(4.3);
    expect(averageRating(2, 9)).toBe(4.5);
  });
});

describe("spam limits", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  it(`allows ${REVIEWS_PER_HOUR} reviews an hour and one change a minute per review`, () => {
    expect(rateLimitOutcome({ recentCount: REVIEWS_PER_HOUR - 1, ownLastUpdate: null, now })).toBe("ok");
    expect(rateLimitOutcome({ recentCount: REVIEWS_PER_HOUR, ownLastUpdate: null, now })).toBe("rate_limited");
    expect(rateLimitOutcome({ recentCount: 1, ownLastUpdate: new Date(now.getTime() - 10_000), now })).toBe("rate_limited");
    expect(rateLimitOutcome({ recentCount: 1, ownLastUpdate: new Date(now.getTime() - REVIEW_EDIT_COOLDOWN_SECONDS * 1000), now })).toBe("ok");
  });
});
