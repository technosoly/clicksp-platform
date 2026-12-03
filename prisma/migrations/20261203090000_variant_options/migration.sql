-- Product options: each variant can carry a model and a colour that the
-- customer picks on the product page. Names are translatable (fa/en); the
-- colour swatch is a plain #rrggbb value. Additive only: nothing is dropped.
ALTER TABLE "product_variants" ADD COLUMN "color_hex" VARCHAR(7);
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_color_hex_format" CHECK ("color_hex" IS NULL OR "color_hex" ~ '^#[0-9a-f]{6}$');

CREATE TABLE "product_variant_translations" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "variant_id" UUID NOT NULL,
    "locale" VARCHAR(10) NOT NULL,
    "model_name" VARCHAR(100),
    "color_name" VARCHAR(60),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_variant_translations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_variant_translations_variant_id_locale_key" ON "product_variant_translations"("variant_id", "locale");

ALTER TABLE "product_variant_translations" ADD CONSTRAINT "product_variant_translations_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_variant_translations" ADD CONSTRAINT "product_variant_translations_locale_fkey" FOREIGN KEY ("locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_variant_translations" ADD CONSTRAINT "product_variant_translations_has_value" CHECK ("model_name" IS NOT NULL OR "color_name" IS NOT NULL);

CREATE TRIGGER product_variant_translations_set_updated_at BEFORE UPDATE ON "product_variant_translations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
