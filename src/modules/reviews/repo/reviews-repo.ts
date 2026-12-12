/** Database access for the reviews module (`product_reviews`, `product_rating_stats`). */
import type { DbClient } from "@/lib/db";
import type { ReviewStatus } from "../domain/review";

export async function reviewOf(client: DbClient, productId: string, userId: string) {
  return client.productReview.findUnique({
    where: { productId_userId: { productId, userId } },
    select: { id: true, rating: true, body: true, status: true, submittedAt: true },
  });
}

/** Reviews this customer wrote or changed since the given time (spam limit). */
export async function recentReviewCount(client: DbClient, userId: string, since: Date): Promise<number> {
  return client.productReview.count({ where: { userId, submittedAt: { gte: since } } });
}

/**
 * Writes the customer's review of a product: a new one, or their existing one
 * changed and sent back to the moderation queue (one review per customer and
 * product, enforced by the unique index).
 */
export async function upsertReview(
  client: DbClient,
  input: { productId: string; userId: string; rating: number; body: string | null; authorName: string; locale: string; at: Date },
) {
  const data = { rating: input.rating, body: input.body, authorName: input.authorName, locale: input.locale, status: "pending", decidedById: null, decidedAt: null, submittedAt: input.at };
  return client.productReview.upsert({
    where: { productId_userId: { productId: input.productId, userId: input.userId } },
    create: { productId: input.productId, userId: input.userId, ...data },
    update: data,
    select: { id: true, status: true },
  });
}

export async function reviewById(client: DbClient, id: string) {
  return client.productReview.findUnique({ where: { id }, select: { id: true, productId: true, userId: true, rating: true, status: true } });
}

/** Sets a decision unless the review already has it; false when nothing changed. */
export async function decideReviewRow(client: DbClient, id: string, from: ReviewStatus, to: "approved" | "rejected", decidedById: string, at: Date): Promise<boolean> {
  const { count } = await client.productReview.updateMany({ where: { id, status: from }, data: { status: to, decidedById, decidedAt: at } });
  return count === 1;
}

export async function deleteReviewRow(client: DbClient, id: string): Promise<boolean> {
  const { count } = await client.productReview.deleteMany({ where: { id } });
  return count === 1;
}

/** The moderation list: reviews in one state with their product's title and code (SKU) and the author's phone. */
export async function reviewsForModeration(client: DbClient, status: ReviewStatus, skip: number, take: number) {
  const where = { status };
  const [rows, total] = await Promise.all([
    client.productReview.findMany({
      where,
      orderBy: [{ submittedAt: status === "pending" ? "asc" : "desc" }, { id: "asc" }],
      skip,
      take,
      select: {
        id: true,
        rating: true,
        body: true,
        authorName: true,
        locale: true,
        status: true,
        createdAt: true,
        submittedAt: true,
        decidedAt: true,
        user: { select: { phoneNumber: true } },
        decidedBy: { select: { name: true, username: true } },
        product: {
          select: {
            id: true,
            status: true,
            translations: { select: { locale: true, title: true, slug: true } },
            variants: { where: { deletedAt: null }, orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { sku: "asc" }], take: 1, select: { sku: true } },
          },
        },
      },
    }),
    client.productReview.count({ where }),
  ]);
  return { rows, total };
}

export async function reviewCountsByStatus(client: DbClient): Promise<Record<ReviewStatus, number>> {
  const groups = await client.productReview.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<ReviewStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const g of groups) if (g.status in counts) counts[g.status as ReviewStatus] = g._count._all;
  return counts;
}

/** Approved reviews of a product with a comment, newest first. */
export async function approvedReviews(client: DbClient, productId: string, take: number) {
  return client.productReview.findMany({
    where: { productId, status: "approved", body: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: { id: true, rating: true, body: true, authorName: true, createdAt: true },
  });
}

export async function ratingStat(client: DbClient, productId: string) {
  return client.productRatingStat.findUnique({ where: { productId }, select: { ratingCount: true, ratingTotal: true } });
}
