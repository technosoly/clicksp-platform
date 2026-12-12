import "server-only";
import { db, transaction } from "@/lib/db";
import type { RequestMeta } from "@/lib/http/request-meta";
import { countRecentAuditActions, recordAudit } from "@/modules/audit/service/audit";
import { productForSharing } from "@/modules/catalog/service/storefront";
import { myProfile, type CurrentCustomer } from "@/modules/identity/service/current-customer";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import {
  authorFullName,
  averageRating,
  publicAuthorName,
  rateLimitOutcome,
  REVIEW_STATUSES,
  reviewBlocker,
  reviewInputSchema,
  STORE_REVIEWS_SHOWN,
  type ReviewInput,
  type ReviewStatus,
} from "../domain/review";
import {
  approvedReviews,
  decideReviewRow,
  deleteReviewRow,
  ratingStat,
  reviewById,
  reviewCountsByStatus,
  reviewOf,
  reviewsForModeration,
  upsertReview,
} from "../repo/reviews-repo";

/**
 * Product reviews. A signed-in customer with a verified mobile number and a
 * first and last name on their profile writes one review per product (a 1-5
 * star rating and an optional plain-text comment); writing again changes it.
 * Every new or changed review waits in the moderation queue until an admin
 * with review.moderate approves it. Only approved reviews are shown and
 * counted in the product's rating (product_rating_stats, kept by a trigger).
 */

const IS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Store side ---------------------------------------------------------------------

export interface ProductReviewsView {
  count: number;
  average: number;
  reviews: { id: string; rating: number; body: string; author: string; createdAt: Date }[];
}

/** The product's approved rating and its newest approved comments (a public read). */
export async function productReviews(productId: string): Promise<ProductReviewsView> {
  if (!IS_UUID.test(productId)) return { count: 0, average: 0, reviews: [] };
  const [stat, rows] = await Promise.all([ratingStat(db(), productId), approvedReviews(db(), productId, STORE_REVIEWS_SHOWN)]);
  const count = stat?.ratingCount ?? 0;
  return {
    count,
    average: averageRating(count, stat?.ratingTotal ?? 0),
    reviews: rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body ?? "", author: publicAuthorName(r.authorName), createdAt: r.createdAt })),
  };
}

export type ReviewFormView =
  | { state: "signed_out" }
  | { state: "incomplete_profile" }
  | { state: "ready"; own: { rating: number; body: string; status: ReviewStatus } | null };

/** What the review form shows this visitor on a product page. */
export async function reviewFormFor(customer: CurrentCustomer | null, productId: string): Promise<ReviewFormView> {
  if (!customer) return { state: "signed_out" };
  const profile = await myProfile(customer);
  if (reviewBlocker(profile, customer.phone)) return { state: "incomplete_profile" };
  const own = IS_UUID.test(productId) ? await reviewOf(db(), productId, customer.userId) : null;
  return { state: "ready", own: own ? { rating: own.rating, body: own.body ?? "", status: own.status as ReviewStatus } : null };
}

export type SubmitReviewResult =
  | { status: "ok"; reviewId: string }
  | { status: "signed_out" }
  | { status: "incomplete_profile" }
  | { status: "not_found" }
  | { status: "rate_limited" }
  | { status: "invalid"; error: string };

/**
 * The signed-in customer writes or changes their review of a product in the
 * store. The customer comes from the session only; the product must be in
 * the shop. Submissions of one customer are serialized so the spam limits
 * hold under concurrent requests.
 */
export async function submitReview(
  customer: CurrentCustomer | null,
  productId: string,
  input: ReviewInput,
  locale: "fa" | "en",
  meta: RequestMeta,
  now = new Date(),
): Promise<SubmitReviewResult> {
  if (!customer) return { status: "signed_out" };
  const profile = await myProfile(customer);
  if (reviewBlocker(profile, customer.phone)) return { status: "incomplete_profile" };
  if (!IS_UUID.test(productId) || !(await productForSharing(productId))) return { status: "not_found" };
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", error: parsed.error.issues[0]?.message ?? "invalid" };
  const { rating, body } = parsed.data;

  return transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review:${customer.userId}`}))`;
    // Every submission counts (a new review or a change), so editing the same reviews over and over is limited too.
    const [recent, own] = await Promise.all([
      countRecentAuditActions(tx, customer.userId, ["review.submitted", "review.updated"], new Date(now.getTime() - 3_600_000)),
      reviewOf(tx, productId, customer.userId),
    ]);
    if (rateLimitOutcome({ recentCount: recent, ownLastUpdate: own?.submittedAt ?? null, now }) !== "ok") return { status: "rate_limited" as const };
    const saved = await upsertReview(tx, { productId, userId: customer.userId, rating, body, authorName: authorFullName(profile), locale, at: now });
    await recordAudit(tx, meta, {
      actorUserId: customer.userId,
      action: own ? "review.updated" : "review.submitted",
      entityType: "product_review",
      entityId: saved.id,
      before: own ? { rating: own.rating, status: own.status } : undefined,
      after: { productId, rating, hasComment: body !== null },
    });
    return { status: "ok" as const, reviewId: saved.id };
  });
}

// Moderation ------------------------------------------------------------------------

export const MODERATION_PAGE_SIZE = 20;

function moderatorId(actor: Actor): string {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("review.moderate", "not_admin");
  return actor.userId;
}

export function isReviewStatus(value: unknown): value is ReviewStatus {
  return typeof value === "string" && (REVIEW_STATUSES as readonly string[]).includes(value);
}

/** The Reviews area: one state's reviews with product title and code, and the count in each state. */
export async function reviewsForModerator(actor: Actor, status: ReviewStatus, page: number, locale: "fa" | "en") {
  moderatorId(actor);
  await authorize(actor, "review.moderate", { type: "product_review" });
  const p = Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
  // The author's mobile number is customer data: shown only to admins who may see customers.
  const showPhone = actor.permissions.has("customer.view");
  const [{ rows, total }, counts] = await Promise.all([reviewsForModeration(db(), status, (p - 1) * MODERATION_PAGE_SIZE, MODERATION_PAGE_SIZE), reviewCountsByStatus(db())]);
  return {
    counts,
    page: p,
    pages: Math.max(1, Math.ceil(total / MODERATION_PAGE_SIZE)),
    reviews: rows.map((r) => {
      const text = r.product.translations.find((t) => t.locale === locale) ?? r.product.translations.find((t) => t.locale === "fa") ?? r.product.translations[0];
      return {
        id: r.id,
        rating: r.rating,
        body: r.body,
        authorName: r.authorName,
        phone: showPhone ? r.user.phoneNumber : null,
        locale: r.locale,
        status: r.status as ReviewStatus,
        createdAt: r.createdAt,
        submittedAt: r.submittedAt,
        version: r.submittedAt.toISOString(),
        decidedAt: r.decidedAt,
        decidedBy: r.decidedBy ? r.decidedBy.name || r.decidedBy.username || "" : null,
        product: { id: r.product.id, title: text?.title ?? "", slug: text?.slug ?? null, sku: r.product.variants[0]?.sku ?? null, inShop: r.product.status === "active" },
      };
    }),
  };
}

/** How many reviews wait for a moderator, for the badge in the admin menu (0 for admins without review.moderate). */
export async function countPendingReviews(actor: Actor): Promise<number> {
  if (actor.kind !== "admin" || !actor.permissions.has("review.moderate")) return 0;
  await authorize(actor, "review.moderate", { type: "product_review" }, { stepUp: false });
  return (await reviewCountsByStatus(db())).pending;
}

export type ModerationResult = { status: "ok" } | { status: "not_found" } | { status: "already_decided" } | { status: "changed" };

/**
 * Approves or rejects a review. A pending review can go either way; an
 * approved one can be taken down (rejected) and a rejected one approved after
 * all. The rating totals follow in the same transaction (trigger).
 */
export async function decideReview(
  actor: Actor,
  reviewId: string,
  decision: "approve" | "reject",
  /** The review's submittedAt as the moderator saw it (ISO): a review the customer changed since is not decided. */
  seenVersion: string,
  now = new Date(),
): Promise<ModerationResult> {
  const userId = moderatorId(actor);
  const review = IS_UUID.test(reviewId) ? await reviewById(db(), reviewId) : null;
  await authorize(actor, "review.moderate", { type: "product_review", id: review?.id });
  if (!review) return { status: "not_found" };
  const to = decision === "approve" ? "approved" : "rejected";
  const seen = new Date(seenVersion);
  if (Number.isNaN(seen.getTime()) || seen.getTime() !== review.submittedAt.getTime()) return { status: "changed" };
  if (review.status === to) return { status: "already_decided" };
  return transaction(async (tx) => {
    // Compare-and-set on the state and the version read: a concurrent edit or decision wins, this one reports it.
    if (!(await decideReviewRow(tx, review.id, review.status as ReviewStatus, review.submittedAt, to, userId, now))) return { status: "changed" as const };
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: decision === "approve" ? "review.approved" : "review.rejected",
      entityType: "product_review",
      entityId: review.id,
      before: { status: review.status },
      after: { status: to, productId: review.productId, rating: review.rating },
    });
    return { status: "ok" as const };
  });
}

/** Deletes a review for good (spam). Its rating leaves the totals (trigger). */
export async function deleteReview(actor: Actor, reviewId: string): Promise<ModerationResult> {
  const userId = moderatorId(actor);
  const review = IS_UUID.test(reviewId) ? await reviewById(db(), reviewId) : null;
  await authorize(actor, "review.moderate", { type: "product_review", id: review?.id });
  if (!review) return { status: "not_found" };
  return transaction(async (tx) => {
    if (!(await deleteReviewRow(tx, review.id))) return { status: "not_found" as const };
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "review.deleted",
      entityType: "product_review",
      entityId: review.id,
      before: { status: review.status, productId: review.productId, rating: review.rating, authorId: review.userId },
    });
    return { status: "ok" as const };
  });
}
