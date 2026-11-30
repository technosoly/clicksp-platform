-- The postal code of a saved delivery address is optional (account panel).
-- When given it must still be 10 digits (CHECK delivery_addresses_postal_code).
-- An order's own address (order_addresses) still requires it: checkout asks for it.
ALTER TABLE "delivery_addresses" ALTER COLUMN "postal_code" DROP NOT NULL;
