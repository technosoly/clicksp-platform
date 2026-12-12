-- The product description ("short description" before) may now hold up to
-- 3000 characters: it carries the size and point marks of the description
-- editor (src/lib/rich-text). Widening a VARCHAR keeps every existing row.

-- AlterTable
ALTER TABLE "product_translations" ALTER COLUMN "short_description" SET DATA TYPE VARCHAR(3000);
