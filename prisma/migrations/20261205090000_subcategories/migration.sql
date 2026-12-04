-- Sub-categories: brand and model tags a product carries beside its main
-- categories, kept apart from the category tree. Customers filter the shop
-- by them. Additive: no existing table or row is changed or removed.
-- CreateEnum
CREATE TYPE "subcategory_kind" AS ENUM ('brand', 'model');

-- CreateTable
CREATE TABLE "subcategories" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "kind" "subcategory_kind" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subcategories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subcategory_translations" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "subcategory_id" UUID NOT NULL,
    "locale" VARCHAR(10) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "search_name" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subcategory_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_subcategories" (
    "product_id" UUID NOT NULL,
    "subcategory_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_subcategories_pkey" PRIMARY KEY ("product_id","subcategory_id")
);

-- CreateIndex
CREATE INDEX "subcategories_kind_sort_order_idx" ON "subcategories"("kind", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "subcategory_translations_subcategory_id_locale_key" ON "subcategory_translations"("subcategory_id", "locale");

-- CreateIndex
CREATE INDEX "product_subcategories_subcategory_id_idx" ON "product_subcategories"("subcategory_id");

-- AddForeignKey
ALTER TABLE "subcategory_translations" ADD CONSTRAINT "subcategory_translations_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "subcategories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subcategory_translations" ADD CONSTRAINT "subcategory_translations_locale_fkey" FOREIGN KEY ("locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_subcategories" ADD CONSTRAINT "product_subcategories_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_subcategories" ADD CONSTRAINT "product_subcategories_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "subcategories"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "subcategory_translations" ADD CONSTRAINT "subcategory_translations_name_not_blank" CHECK (btrim("name") <> '' AND btrim("search_name") <> '');
ALTER TABLE "subcategories" ADD CONSTRAINT "subcategories_sort_order_range" CHECK ("sort_order" BETWEEN 0 AND 100000);

CREATE TRIGGER subcategories_set_updated_at BEFORE UPDATE ON "subcategories" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER subcategory_translations_set_updated_at BEFORE UPDATE ON "subcategory_translations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Carry over the earlier set-up, where brands and models were filed as
-- children of categories named "برند"/"Brand" and "مدل"/"Model": each such
-- child becomes a sub-category of that kind (same names), and the products
-- filed under it are tagged with it. The old categories are left as they
-- are, for the owner to delete from the admin panel when ready.
CREATE TEMP TABLE subcategory_carry AS
SELECT DISTINCT ON (o.kind, fa.search_name)
       o.kind, c.id AS category_id, c.sort_order, c.is_active, gen_uuid_v7() AS subcategory_id
  FROM (
        SELECT DISTINCT t.category_id,
               (CASE WHEN t.search_name LIKE 'برند%' OR t.search_name LIKE 'brand%' THEN 'brand' ELSE 'model' END)::subcategory_kind AS kind
          FROM category_translations t
          JOIN categories oc ON oc.id = t.category_id AND oc.deleted_at IS NULL
         WHERE t.search_name LIKE 'برند%' OR t.search_name LIKE 'brand%' OR t.search_name LIKE 'مدل%' OR t.search_name LIKE 'model%'
       ) o
  JOIN categories c ON c.parent_id = o.category_id AND c.deleted_at IS NULL
  JOIN category_translations fa ON fa.category_id = c.id AND fa.locale = 'fa'
 ORDER BY o.kind, fa.search_name, c.depth, c.sort_order, c.created_at;

INSERT INTO subcategories (id, kind, sort_order, is_active)
SELECT subcategory_id, kind, LEAST(GREATEST(sort_order, 0), 100000), is_active FROM subcategory_carry;

INSERT INTO subcategory_translations (subcategory_id, locale, name, search_name)
SELECT s.subcategory_id, t.locale, left(t.name, 100), left(t.search_name, 200)
  FROM subcategory_carry s
  JOIN category_translations t ON t.category_id = s.category_id
 WHERE btrim(t.name) <> '' AND btrim(t.search_name) <> '';

INSERT INTO product_subcategories (product_id, subcategory_id)
SELECT DISTINCT pc.product_id, s.subcategory_id
  FROM subcategory_carry s
  JOIN product_categories pc ON pc.category_id = s.category_id
ON CONFLICT DO NOTHING;
DROP TABLE subcategory_carry;
