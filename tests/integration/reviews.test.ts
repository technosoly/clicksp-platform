import { afterAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { AuthzError } from "@/modules/rbac/service/authorize";
import { decideReview as decideAt, deleteReview, productReviews, reviewFormFor, reviewsForModerator, submitReview } from "@/modules/reviews/service/reviews";
import { actorFor, meta, q } from "./admin-actors";
import { dbError, inTx, uid } from "./helpers";
import { customer, ok, part } from "./order-fixtures";

afterAll(async () => {
  await prisma().$disconnect();
});

/** A signed-in customer; with a first and last name on the profile unless `named` is false. */
async function reviewer(named = true) {
  const c = await customer();
  if (named) await q("INSERT INTO user_profiles (user_id, first_name, last_name) VALUES ($1, 'TEST سارا', $2)", [c.userId, `کریمی${uid()}`]);
  return c;
}
const stats = async (productId: string) =>
  (await q<{ rating_count: number; rating_total: number }>("SELECT rating_count, rating_total FROM product_rating_stats WHERE product_id = $1", [productId]))[0] ?? { rating_count: 0, rating_total: 0 };
/** Lets the customer change the review again (past the one-minute cooldown). */
const coolDown = (userId: string) => q("UPDATE product_reviews SET submitted_at = submitted_at - interval '2 hours' WHERE user_id = $1", [userId]);
/** Decides a review as the moderator would, with the version shown on the page. */
async function decideReview(actor: Parameters<typeof decideAt>[0], reviewId: string, decision: "approve" | "reject") {
  const [row] = await q<{ v: Date }>("SELECT submitted_at AS v FROM product_reviews WHERE id = $1", [reviewId]);
  return decideAt(actor, reviewId, decision, (row?.v ?? new Date(0)).toISOString());
}
const submit = (c: Awaited<ReturnType<typeof customer>> | null, productId: string, rating: string, body = "") => submitReview(c, productId, { rating, body }, "fa", meta());

describe("writing a review", () => {
  it("needs a signed-in customer with a first and last name", async () => {
    const { productId } = await part(0);
    expect(await submit(null, productId, "5")).toEqual({ status: "signed_out" });
    expect(await reviewFormFor(null, productId)).toEqual({ state: "signed_out" });

    const nameless = await reviewer(false);
    expect(await submit(nameless, productId, "5")).toEqual({ status: "incomplete_profile" });
    expect(await reviewFormFor(nameless, productId)).toEqual({ state: "incomplete_profile" });
    await q("INSERT INTO user_profiles (user_id, first_name) VALUES ($1, 'TEST فقط نام')", [nameless.userId]);
    expect(await submit(nameless, productId, "5")).toEqual({ status: "incomplete_profile" });

    const named = await reviewer();
    expect(await reviewFormFor(named, productId)).toEqual({ state: "ready", own: null });
    expect((await submit(named, productId, "5", "کیفیت <b>عالی</b>")).status).toBe("ok");
    const [row] = await q<{ status: string; rating: number; body: string; author_name: string; locale: string }>("SELECT status, rating, body, author_name, locale FROM product_reviews WHERE user_id = $1", [named.userId]);
    expect(row).toMatchObject({ status: "pending", rating: 5, body: "کیفیت عالی", locale: "fa" });
    expect(row!.author_name).toMatch(/^TEST سارا کریمی/);
    const [audit] = await q<{ action: string; actor_user_id: string }>("SELECT action, actor_user_id FROM audit_logs WHERE entity_type = 'product_review' AND actor_user_id = $1", [named.userId]);
    expect(audit).toEqual({ action: "review.submitted", actor_user_id: named.userId });
  });

  it("refuses a bad rating, links and products that aren't in the shop", async () => {
    const { productId } = await part(0);
    const c = await reviewer();
    expect(await submit(c, productId, "6")).toEqual({ status: "invalid", error: "invalid_rating" });
    expect(await submit(c, productId, "")).toEqual({ status: "invalid", error: "invalid_rating" });
    expect(await submit(c, productId, "4", "بخرید از www.spam.ir")).toEqual({ status: "invalid", error: "no_links" });
    expect(await submit(c, "00000000-0000-7000-8000-000000000000", "4")).toEqual({ status: "not_found" });
    expect(await submit(c, "not-a-uuid", "4")).toEqual({ status: "not_found" });
    const [draft] = await q<{ id: string }>("UPDATE products SET status = 'draft' WHERE id = $1 RETURNING id", [productId]);
    expect(await submit(c, draft!.id, "4")).toEqual({ status: "not_found" });
  });

  it("keeps one review per customer and product; a change goes back for approval", async () => {
    const { productId } = await part(0);
    const ba = await actorFor("business_admin");
    const c = await reviewer();
    const first = ok(await submit(c, productId, "2", "معمولی"));
    ok(await decideReview(ba, first.reviewId, "approve"));
    expect(await stats(productId)).toEqual({ rating_count: 1, rating_total: 2 });

    // Within a minute the same review can't be changed again.
    expect(await submit(c, productId, "5")).toEqual({ status: "rate_limited" });
    await coolDown(c.userId);
    const second = ok(await submit(c, productId, "5", "بعد از یک ماه هنوز خوب است"));
    expect(second.reviewId).toBe(first.reviewId);
    const rows = await q<{ status: string; rating: number; decided_at: Date | null }>("SELECT status, rating, decided_at FROM product_reviews WHERE product_id = $1", [productId]);
    expect(rows).toEqual([{ status: "pending", rating: 5, decided_at: null }]);
    // Back in the queue: it leaves the rating until approved again.
    expect(await stats(productId)).toEqual({ rating_count: 0, rating_total: 0 });
    expect(await reviewFormFor(c, productId)).toEqual({ state: "ready", own: { rating: 5, body: "بعد از یک ماه هنوز خوب است", status: "pending" } });
  });

  it("limits a customer to a few reviews an hour", async () => {
    const c = await reviewer();
    for (let i = 0; i < 5; i++) ok(await submit(c, (await part(0)).productId, "4"));
    expect(await submit(c, (await part(0)).productId, "4")).toEqual({ status: "rate_limited" });
  });

  it("counts every change toward the hourly limit, not only new reviews", async () => {
    const { productId } = await part(0);
    const c = await reviewer();
    for (let i = 0; i < 5; i++) {
      ok(await submit(c, productId, String((i % 5) + 1)));
      await coolDown(c.userId);
    }
    expect(await submit(c, productId, "5")).toEqual({ status: "rate_limited" });
  });
});

describe("moderation and the product's rating", () => {
  it("shows only approved reviews and averages the approved ratings", async () => {
    const { productId } = await part(0);
    const ba = await actorFor("business_admin");
    const sa = await actorFor("super_admin");
    const [a, b, c] = [await reviewer(), await reviewer(), await reviewer()];
    const ra = ok(await submit(a, productId, "5", "عالی بود"));
    const rb = ok(await submit(b, productId, "3", "خوب ولی دیر رسید"));
    const rc = ok(await submit(c, productId, "4"));

    expect(await productReviews(productId)).toEqual({ count: 0, average: 0, reviews: [] });

    ok(await decideReview(ba, ra.reviewId, "approve"));
    ok(await decideReview(sa, rb.reviewId, "approve"));
    ok(await decideReview(ba, rc.reviewId, "approve"));
    const view = await productReviews(productId);
    expect(view.count).toBe(3);
    expect(view.average).toBe(4);
    // Only reviews with a comment are shown as bubbles; the name is first name and last initial.
    expect(view.reviews.map((r) => r.body).sort()).toEqual(["خوب ولی دیر رسید", "عالی بود"]);
    expect(view.reviews[0]!.author).toMatch(/^TEST سارا ک\.$/);

    // A review its writer changed after the moderator opened the page is not decided on the old version.
    await coolDown(c.userId);
    const stale = (await q<{ v: Date }>("SELECT submitted_at AS v FROM product_reviews WHERE id = $1", [rc.reviewId]))[0]!.v.toISOString();
    ok(await submit(c, productId, "1", "نظرم عوض شد"));
    expect(await decideAt(ba, rc.reviewId, "approve", stale)).toEqual({ status: "changed" });
    expect(await decideAt(ba, rc.reviewId, "approve", "nonsense")).toEqual({ status: "changed" });
    expect(await stats(productId)).toEqual({ rating_count: 2, rating_total: 8 });
    ok(await decideReview(ba, rc.reviewId, "approve"));
    expect(await stats(productId)).toEqual({ rating_count: 3, rating_total: 9 });

    // Taking one down and deleting another leave the totals right.
    ok(await decideReview(ba, rb.reviewId, "reject"));
    expect(await stats(productId)).toEqual({ rating_count: 2, rating_total: 6 });
    expect(await decideReview(ba, rb.reviewId, "reject")).toEqual({ status: "already_decided" });
    ok(await deleteReview(sa, rc.reviewId));
    expect(await stats(productId)).toEqual({ rating_count: 1, rating_total: 5 });
    expect((await productReviews(productId)).average).toBe(5);

    const actions = await q<{ action: string }>("SELECT action FROM audit_logs WHERE entity_type = 'product_review' AND entity_id = ANY($1::uuid[]) AND actor_user_id IN ($2, $3) ORDER BY occurred_at, id", [
      [ra.reviewId, rb.reviewId, rc.reviewId],
      ba.userId,
      sa.userId,
    ]);
    expect(actions.map((x) => x.action)).toEqual(["review.approved", "review.approved", "review.approved", "review.approved", "review.rejected", "review.deleted"]);
  });

  it("lists new reviews with the product's title and code for moderators", async () => {
    const { productId } = await part(0);
    const ba = await actorFor("business_admin");
    const c = await reviewer();
    const r = ok(await submit(c, productId, "1", "اندازه نبود"));
    const [{ sku }] = (await q<{ sku: string }>("SELECT sku FROM product_variants WHERE product_id = $1", [productId])) as [{ sku: string }];
    let found: Awaited<ReturnType<typeof reviewsForModerator>>["reviews"][number] | undefined;
    for (let page = 1; !found && page <= 50; page++) {
      const list = await reviewsForModerator(ba, "pending", page, "fa");
      found = list.reviews.find((x) => x.id === r.reviewId);
      if (page >= list.pages) break;
    }
    expect(found).toMatchObject({ rating: 1, body: "اندازه نبود", status: "pending", phone: c.phone, product: { id: productId, sku, inShop: true } });
    expect(found!.product.title).toMatch(/^TEST سفارش/);
    expect((await reviewsForModerator(ba, "pending", 1, "fa")).counts.pending).toBeGreaterThan(0);
  });

  it("denies Store Staff (no review.moderate by default) and customers' actors", async () => {
    const { productId } = await part(0);
    const staff = await actorFor("store_staff");
    const r = ok(await submit(await reviewer(), productId, "5", "خوب"));
    await expect(reviewsForModerator(staff, "pending", 1, "fa")).rejects.toBeInstanceOf(AuthzError);
    await expect(decideReview(staff, r.reviewId, "approve")).rejects.toBeInstanceOf(AuthzError);
    await expect(deleteReview(staff, r.reviewId)).rejects.toBeInstanceOf(AuthzError);
    const customerActor = { ...staff, kind: "customer" as const, level: null };
    await expect(decideReview(customerActor, r.reviewId, "approve")).rejects.toBeInstanceOf(AuthzError);
    expect((await q<{ status: string }>("SELECT status FROM product_reviews WHERE id = $1", [r.reviewId]))[0]!.status).toBe("pending");
    const denied = await q("SELECT 1 FROM security_events WHERE type = 'authz.denied' AND user_id = $1", [staff.userId]);
    expect(denied.length).toBeGreaterThan(0);
  });

  it("seeds review.moderate for Super Admin and Business Admin only", async () => {
    const roles = await q<{ key: string }>(
      "SELECT r.key FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE p.key = 'review.moderate' ORDER BY r.key",
    );
    expect(roles.map((r) => r.key)).toEqual(["business_admin", "super_admin"]);
  });
});

describe("database rules", () => {
  it("refuses HTML, bad ratings, a second review and a pending row with a decision", async () => {
    const { productId } = await part(0);
    const c = await reviewer();
    await inTx(async (tx) => {
      const insert = (rating: number, body: string | null, status = "pending", decided = false) =>
        dbError(tx, `INSERT INTO product_reviews (product_id, user_id, rating, body, author_name, locale, status, decided_at) VALUES ($1, $2, $3, $4, 'TEST', 'fa', $5, ${decided ? "now()" : "NULL"})`, [productId, c.userId, rating, body, status]);
      expect((await insert(4, "<img src=x>"))?.constraint).toBe("product_reviews_body_check");
      expect((await insert(6, null))?.constraint).toBe("product_reviews_rating_check");
      expect((await insert(4, null, "pending", true))?.constraint).toBe("product_reviews_decision_check");
      expect((await insert(4, null, "approved", false))?.constraint).toBe("product_reviews_decision_check");
      expect(await insert(4, "خوب")).toBeNull();
      expect((await insert(3, null))?.constraint).toBe("product_reviews_product_id_user_id_key");
    });
  });
});
