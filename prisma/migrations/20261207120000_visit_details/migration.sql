-- Visit details for the admin "Visits" area. Additive: existing rows keep
-- their values (the new columns are empty or false for them). Like the IP
-- address, these columns live only in the raw log (visit_hits), which the
-- visits-purge job trims to the retention period.
ALTER TABLE "visit_hits"
    ADD COLUMN "user_agent" VARCHAR(500),
    ADD COLUMN "is_bot" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "is_team" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "not_found" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "device" VARCHAR(10),
    ADD COLUMN "os" VARCHAR(40),
    ADD COLUMN "browser" VARCHAR(40),
    ADD COLUMN "device_model" VARCHAR(60),
    ADD COLUMN "screen" VARCHAR(11),
    ADD COLUMN "language" VARCHAR(35),
    ADD COLUMN "country" VARCHAR(2),
    ADD COLUMN "region" VARCHAR(80),
    ADD COLUMN "city" VARCHAR(80),
    ADD COLUMN "isp" VARCHAR(120);

ALTER TABLE "visit_hits" ADD CONSTRAINT "visit_hits_device_check" CHECK ("device" IS NULL OR "device" IN ('mobile', 'tablet', 'desktop'));
ALTER TABLE "visit_hits" ADD CONSTRAINT "visit_hits_country_check" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "visit_hits" ADD CONSTRAINT "visit_hits_screen_check" CHECK ("screen" IS NULL OR "screen" ~ '^[0-9]{2,5}x[0-9]{2,5}$');

