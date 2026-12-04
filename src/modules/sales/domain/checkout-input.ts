/**
 * What the customer types at checkout. Everything else on the order (prices,
 * totals, the phone number of the account) comes from the server.
 *
 * Two delivery methods only: 'shipping' (sent by carrier, carriage paid by
 * the customer on delivery, so the order carries no shipping charge) and
 * 'pickup' (collected at the store, no address). Both are paid online.
 */
import { z } from "zod";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";
import { isProvinceCode } from "@/modules/shipping/service/provinces";
import { normalizeIranianMobile } from "@/modules/identity/service/phone";
import { isDeliveryMethod, type DeliveryMethod } from "./delivery";

export { DELIVERY_METHODS, isDeliveryMethod, type DeliveryMethod } from "./delivery";

const text = (min: number, max: number, error: string) => z.string().transform((v) => normalizeForStorage(v).trim()).pipe(z.string().min(min, error).max(max, error));
const optional = (max: number, error: string) => z.string().transform((v) => normalizeForStorage(toEnDigits(v)).trim() || null).pipe(z.string().max(max, error).nullable());
const required = (max: number, error: string) => z.string().transform((v) => normalizeForStorage(toEnDigits(v)).trim()).pipe(z.string().min(1, error).max(max, error));
/** A postal code, when given, is 10 digits. */
const postalCode = z
  .string()
  .transform((v) => toEnDigits(v).replace(/[\s-]/g, "") || null)
  .pipe(z.string().regex(/^\d{10}$/, "invalid_postal_code").nullable());

export const phoneSchema = z.string().transform((v, ctx) => {
  const phone = normalizeIranianMobile(v);
  if (!phone) ctx.addIssue({ code: "custom", message: "invalid_phone" });
  return phone ?? "";
});

/** Who receives the order, and how. */
const contactSchema = z.object({
  recipientName: text(2, 160, "invalid_name"),
  phone: phoneSchema,
  delivery: z.string().refine(isDeliveryMethod, "choose_delivery").transform((v) => v as DeliveryMethod),
  note: optional(1000, "invalid_note"),
  saveAddress: z.boolean(),
});

/**
 * A delivery address at checkout: the province (from Iran's 31), the city or
 * town as the customer types it (any town, so none is ever missing from a
 * list), the address, number and unit are required; the postal code is optional.
 */
export const checkoutAddressSchema = z.object({
    provinceCode: z.string().refine(isProvinceCode, "invalid_province"),
    city: text(2, 100, "invalid_city"),
    addressLine: text(5, 500, "invalid_address"),
    plaque: required(20, "invalid_plaque"),
    unit: required(20, "invalid_unit"),
    postalCode,
  });

/**
 * The address on the account panel: province, city and the full address are
 * required; number, unit and postal code are optional (a postal code, when
 * given, is 10 digits).
 */
export const accountAddressSchema = z.object({
  provinceCode: z.string().refine(isProvinceCode, "invalid_province"),
  city: text(2, 100, "invalid_city"),
  addressLine: text(5, 500, "invalid_address"),
  plaque: optional(20, "invalid_plaque"),
  unit: optional(20, "invalid_unit"),
  postalCode,
});

export interface CheckoutInput {
  recipientName: string;
  phone: string;
  delivery: string;
  provinceCode: string;
  city: string;
  addressLine: string;
  plaque: string;
  unit: string;
  postalCode: string;
  note: string;
  saveAddress: boolean;
}

export type CheckoutAddress = z.output<typeof checkoutAddressSchema>;
export type CheckoutData = z.output<typeof contactSchema> & { address: CheckoutAddress | null };

/** Validates a checkout; the address is checked (and kept) only for shipping. */
export function parseCheckoutInput(input: CheckoutInput): { success: true; data: CheckoutData } | { success: false; field: string } {
  const contact = contactSchema.safeParse(input);
  if (!contact.success) return { success: false, field: String(contact.error.issues[0]?.message ?? "invalid") };
  if (contact.data.delivery === "pickup") return { success: true, data: { ...contact.data, saveAddress: false, address: null } };
  const address = checkoutAddressSchema.safeParse(input);
  if (!address.success) return { success: false, field: String(address.error.issues[0]?.message ?? "invalid_address") };
  return { success: true, data: { ...contact.data, address: address.data } };
}

/** How long a new order holds its stock while it awaits payment. */
export const PAYMENT_WINDOW_HOURS = 24;

/** Orders one customer may have awaiting payment at once (stock is held for each). */
export const MAX_OPEN_ORDERS = 2;
