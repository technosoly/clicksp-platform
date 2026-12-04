-- Checkout offers two delivery methods, chosen in code (no carrier tables):
-- 'shipping' (sent with the carrier, carriage paid by the customer on
-- delivery) and 'pickup' (collected at the store). Orders placed before this
-- change keep a NULL delivery_method and their shipping_method_id.
CREATE TYPE "delivery_method" AS ENUM ('shipping', 'pickup');
ALTER TABLE "orders" ADD COLUMN "delivery_method" "delivery_method";

-- A shipment of a new order has no carrier method row.
ALTER TABLE "shipments" ALTER COLUMN "method_id" DROP NOT NULL;

-- The postal code of an order's address is optional at checkout. When given
-- it must still be 10 digits (CHECK order_addresses_postal_code).
ALTER TABLE "order_addresses" ALTER COLUMN "postal_code" DROP NOT NULL;
