-- Storefront visit statistics (admin "Visits" area). Additive: no existing
-- table or row is changed. visit_hits is the raw log with the client IP and is
-- trimmed to the retention period by the visits-purge job; visit_daily_stats
-- holds per-day totals by traffic source (no personal data) and is kept.
-- CreateTable
CREATE TABLE "visit_hits" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitor_id" UUID NOT NULL,
    "visit_start" BOOLEAN NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "referrer_host" VARCHAR(255),
    "path" VARCHAR(300) NOT NULL,
    "ip_address" INET,

    CONSTRAINT "visit_hits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_daily_stats" (
    "day" DATE NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "page_views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "visit_daily_stats_pkey" PRIMARY KEY ("day","source")
);

-- CreateIndex
CREATE INDEX "visit_hits_occurred_at_idx" ON "visit_hits"("occurred_at" DESC);

-- CreateIndex
CREATE INDEX "visit_hits_visitor_id_occurred_at_idx" ON "visit_hits"("visitor_id", "occurred_at" DESC);


-- Source keys are short lowercase words; totals never go negative.
ALTER TABLE "visit_hits" ADD CONSTRAINT "visit_hits_source_check" CHECK ("source" ~ '^[a-z]{2,20}$');
ALTER TABLE "visit_hits" ADD CONSTRAINT "visit_hits_path_check" CHECK (left("path", 1) = '/');
ALTER TABLE "visit_daily_stats" ADD CONSTRAINT "visit_daily_stats_source_check" CHECK ("source" ~ '^[a-z]{2,20}$');
ALTER TABLE "visit_daily_stats" ADD CONSTRAINT "visit_daily_stats_counts_check" CHECK ("visits" >= 0 AND "page_views" >= 0 AND "visits" <= "page_views");
