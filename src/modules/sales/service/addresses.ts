import "server-only";
import { db, transaction } from "@/lib/db";
import type { CurrentCustomer } from "@/modules/identity/service/current-customer";
import { provinceName } from "@/modules/shipping/service/provinces";
import { checkoutInputSchema } from "../domain/checkout-input";
import { makeDefaultAddress, retireAddress, saveDefaultAddress, savedAddresses } from "../repo/order-repo";

/**
 * The customer's saved delivery addresses (added at checkout). Every call is
 * limited to the signed-in customer's own rows.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function myAddresses(customer: CurrentCustomer) {
  return savedAddresses(db(), customer.userId);
}

export async function removeMyAddress(customer: CurrentCustomer, id: string): Promise<boolean> {
  return UUID.test(id) ? retireAddress(db(), customer.userId, id) : false;
}

export async function makeMyDefaultAddress(customer: CurrentCustomer, id: string): Promise<boolean> {
  return UUID.test(id) ? transaction((tx) => makeDefaultAddress(tx, customer.userId, id)) : false;
}

/** The customer's default address (or their newest one), for the account panel. */
export async function myDefaultAddress(customer: CurrentCustomer) {
  return (await savedAddresses(db(), customer.userId))[0] ?? null;
}

export const accountAddressSchema = checkoutInputSchema.pick({ provinceCode: true, city: true, addressLine: true, plaque: true, unit: true, postalCode: true });
export type AccountAddressInput = { provinceCode: string; city: string; addressLine: string; plaque: string; unit: string; postalCode: string };

export type AddressSaveResult = { status: "ok" } | { status: "invalid"; field: string };

/**
 * The customer edits their delivery address on the account panel. It becomes
 * their default address, which checkout fills in; the recipient is the
 * customer, on their own (verified) mobile number.
 */
export async function saveMyAddress(customer: CurrentCustomer, input: AccountAddressInput, recipientName: string): Promise<AddressSaveResult> {
  const parsed = accountAddressSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", field: String(parsed.error.issues[0]?.message ?? "invalid_address") };
  const d = parsed.data;
  const recipient = recipientName.trim().length >= 2 ? recipientName.trim().slice(0, 160) : customer.phone.replace(/^\+98/, "0");
  await transaction((tx) =>
    saveDefaultAddress(tx, customer.userId, {
      recipientName: recipient,
      phone: customer.phone,
      provinceCode: d.provinceCode,
      province: provinceName(d.provinceCode, "fa"),
      city: d.city,
      addressLine: d.addressLine,
      plaque: d.plaque,
      unit: d.unit,
      postalCode: d.postalCode,
    }),
  );
  return { status: "ok" };
}
