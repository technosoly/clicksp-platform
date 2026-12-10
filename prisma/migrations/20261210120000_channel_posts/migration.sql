-- Automatic posts of published products to the store's Telegram and Bale
-- channels. Additive: no existing table or row is changed. One row per
-- product and channel (the last post or failed attempt).
-- CreateTable
CREATE TABLE "channel_posts" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "product_id" UUID NOT NULL,
    "channel" VARCHAR(20) NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "chat_id" VARCHAR(100) NOT NULL,
    "message_id" BIGINT,
    "event_id" UUID NOT NULL,
    "last_error" VARCHAR(500),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "channel_posts_product_id_channel_key" ON "channel_posts"("product_id", "channel");

-- AddForeignKey
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Known channels and states only; a sent post has its message id and time.
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_channel_check" CHECK ("channel" IN ('telegram', 'bale'));
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_status_check" CHECK ("status" IN ('sent', 'failed'));
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_sent_check" CHECK ("status" <> 'sent' OR ("message_id" IS NOT NULL AND "sent_at" IS NOT NULL));

CREATE TRIGGER channel_posts_set_updated_at BEFORE UPDATE ON channel_posts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
