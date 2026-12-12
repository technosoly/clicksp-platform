-- Customer reviews of products and the approved rating totals per product.
-- Additive: no existing table or row is changed.

-- CreateTable
CREATE TABLE "product_reviews" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "product_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rating" SMALLINT NOT NULL,
    "body" VARCHAR(1000),
    "author_name" VARCHAR(170) NOT NULL,
    "locale" VARCHAR(10) NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'pending',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_rating_stats" (
    "product_id" UUID NOT NULL,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "rating_total" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_rating_stats_pkey" PRIMARY KEY ("product_id")
);

-- CreateIndex
CREATE INDEX "product_reviews_product_id_status_created_at_idx" ON "product_reviews"("product_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "product_reviews_status_submitted_at_idx" ON "product_reviews"("status", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "product_reviews_user_id_submitted_at_idx" ON "product_reviews"("user_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "product_reviews_decided_by_idx" ON "product_reviews"("decided_by");

-- CreateIndex
CREATE UNIQUE INDEX "product_reviews_product_id_user_id_key" ON "product_reviews"("product_id", "user_id");

-- AddForeignKey
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_rating_stats" ADD CONSTRAINT "product_rating_stats_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A rating is 1 to 5 stars; known states and store languages only. A comment is
-- plain text: angle brackets are refused, so no HTML can be stored. A pending
-- review has no decision; a decided one has its time.
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected'));
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_locale_check" CHECK ("locale" IN ('fa', 'en'));
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_body_check" CHECK ("body" IS NULL OR (length(btrim("body")) BETWEEN 1 AND 1000 AND "body" !~ '[<>]'));
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_author_check" CHECK (length(btrim("author_name")) >= 1);
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_decision_check" CHECK (("status" = 'pending') = ("decided_at" IS NULL));
ALTER TABLE "product_rating_stats" ADD CONSTRAINT "product_rating_stats_totals_check" CHECK ("rating_count" >= 0 AND "rating_total" >= "rating_count" AND "rating_total" <= 5 * "rating_count");

CREATE TRIGGER product_reviews_set_updated_at BEFORE UPDATE ON product_reviews FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Keeps product_rating_stats equal to the approved reviews of each product:
-- every insert, update and delete adds its change (a row counts only while
-- approved). The UPDATE takes the stats row's lock, so concurrent decisions on
-- one product add up instead of overwriting each other. Nothing is written for
-- a product that is itself being deleted.
CREATE FUNCTION product_rating_stats_add(p_product_id uuid, p_count integer, p_total integer) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_count = 0 AND p_total = 0 THEN
    RETURN;
  END IF;
  UPDATE product_rating_stats
     SET rating_count = rating_count + p_count, rating_total = rating_total + p_total, updated_at = now()
   WHERE product_id = p_product_id;
  IF NOT FOUND AND EXISTS (SELECT 1 FROM products WHERE id = p_product_id) THEN
    INSERT INTO product_rating_stats (product_id, rating_count, rating_total) VALUES (p_product_id, p_count, p_total)
    ON CONFLICT (product_id) DO UPDATE
      SET rating_count = product_rating_stats.rating_count + EXCLUDED.rating_count,
          rating_total = product_rating_stats.rating_total + EXCLUDED.rating_total,
          updated_at = now();
  END IF;
END;
$$;

CREATE FUNCTION product_reviews_stats() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'approved' THEN
    PERFORM product_rating_stats_add(OLD.product_id, -1, -OLD.rating);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.status = 'approved' THEN
    PERFORM product_rating_stats_add(NEW.product_id, 1, NEW.rating);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER product_reviews_stats AFTER INSERT OR UPDATE OF status, rating, product_id OR DELETE ON product_reviews
FOR EACH ROW EXECUTE FUNCTION product_reviews_stats();
