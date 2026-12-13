-- Channel posts become albums that follow the product: the post keeps the ids
-- of its messages and a hash of the text it shows, and any change to a posted
-- product's texts, versions or prices writes a `channels.product_changed`
-- outbox event, so the background job edits the post. Additive: existing
-- rows keep their values (an old single-photo post is edited like an album
-- of one).
ALTER TABLE "channel_posts"
    -- The message that holds the text after the photos (Bale), or the reply with what didn't fit in the caption (Telegram).
    ADD COLUMN "text_message_id" BIGINT,
    -- Whether message_id is a photo (its caption is edited) or a text message.
    ADD COLUMN "has_media" BOOLEAN NOT NULL DEFAULT true,
    -- SHA-256 of the text the post shows now: an edit is sent only when the product's text differs.
    ADD COLUMN "content_hash" CHAR(64),
    -- GitHub mode: SHA-256 of the one-time token the workflow returns with the message ids, while a run is awaited.
    ADD COLUMN "callback_token_hash" CHAR(64),
    ADD COLUMN "awaiting_since" TIMESTAMPTZ(6);

ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_hashes_check"
  CHECK (("content_hash" IS NULL OR "content_hash" ~ '^[0-9a-f]{64}$') AND ("callback_token_hash" IS NULL OR "callback_token_hash" ~ '^[0-9a-f]{64}$'));
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_awaiting_check"
  CHECK (("callback_token_hash" IS NULL) = ("awaiting_since" IS NULL));

-- At most one waiting event per product, due 30 seconds later: a product
-- saved several times in a row is edited once. Locked like
-- search_product_changed (see 20261127130000_search_outbox_trigger), so the
-- runner can't read the product before this change commits. Only products
-- that have a post in a channel get events.
CREATE OR REPLACE FUNCTION channels_product_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  row_data record := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  pid uuid;
BEGIN
  IF TG_TABLE_NAME = 'products' THEN
    pid := row_data.id;
  ELSIF TG_TABLE_NAME = 'product_variant_translations' THEN
    SELECT product_id INTO pid FROM product_variants WHERE id = row_data.variant_id;
  ELSE
    pid := row_data.product_id;
  END IF;
  IF pid IS NULL OR NOT EXISTS (SELECT 1 FROM channel_posts WHERE product_id = pid AND status <> 'failed') THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM outbox_events
   WHERE aggregate_type = 'product' AND aggregate_id = pid AND topic = 'channels.product_changed' AND status = 'pending'
   LIMIT 1
   FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO outbox_events (topic, aggregate_type, aggregate_id, payload, available_at)
    VALUES ('channels.product_changed', 'product', pid, '{}'::jsonb, now() + interval '30 seconds');
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER products_channels_changed AFTER UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION channels_product_changed();
CREATE TRIGGER product_translations_channels_changed AFTER INSERT OR UPDATE OR DELETE ON product_translations
  FOR EACH ROW EXECUTE FUNCTION channels_product_changed();
CREATE TRIGGER product_variants_channels_changed AFTER INSERT OR UPDATE OR DELETE ON product_variants
  FOR EACH ROW EXECUTE FUNCTION channels_product_changed();
CREATE TRIGGER product_variant_translations_channels_changed AFTER INSERT OR UPDATE OR DELETE ON product_variant_translations
  FOR EACH ROW EXECUTE FUNCTION channels_product_changed();
