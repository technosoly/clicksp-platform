/**
 * What the customer types at checkout. Everything else on the order (prices,
 * shipping cost, totals, the phone number of the account) comes from the
 * server.
 */
import { z } from "zod";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";
import { isProvinceCode } from "@/modules/shipping/service/provinces";
import { normalizeIranianMobile } from "@/modules/identity/service/phone";

const text = (min: number, max: number, error: string) => z.string().transform((v) => normalizeForStorage(v).trim()).pipe(z.string().min(min, error).max(max, error));
const optional = (max: number, error: string) => z.string().transform((v) => normalizeForStorage(toEnDigits(v)).trim() || null).pipe(z.string().max(max, error).nullable());

export const checkoutInputSchema = z.object({
  recipientName: text(2, 160, "invalid_name"),
  phone: z.string().transform((v, ctx) => {
    const phone = normalizeIranianMobile(v);
    if (!phone) ctx.addIssue({ code: "custom", message: "invalid_phone" });
    return phone ?? "";
  }),
  provinceCode: z.string().refine(isProvinceCode, "invalid_province"),
  city: text(2, 100, "invalid_city"),
  addressLine: text(5, 500, "invalid_address"),
  plaque: optional(20, "invalid_plaque"),
  unit: optional(20, "invalid_unit"),
  postalCode: z.string().transform((v) => toEnDigits(v).replace(/[\s-]/g, "")).pipe(z.string().regex(/^\d{10}$/, "invalid_postal_code")),
  shippingMethodId: z.uuid("choose_shipping"),
  note: optional(1000, "invalid_note"),
  saveAddress: z.boolean(),
});

/**
 * The address on the account panel: name-independent parts of the checkout
 * address. Province, city and the full address are required; number, unit
 * and postal code are optional (a postal code, when given, is 10 digits).
 */
export const accountAddressSchema = checkoutInputSchema.pick({ provinceCode: true, city: true, addressLine: true, plaque: true, unit: true }).extend({
  postalCode: z
    .string()
    .transform((v) => toEnDigits(v).replace(/[\s-]/g, "") || null)
    .pipe(z.string().regex(/^\d{10}$/, "invalid_postal_code").nullable()),
});

export type CheckoutInput = z.input<typeof checkoutInputSchema>;
export type CheckoutData = z.output<typeof checkoutInputSchema>;

/** How long a new order holds its stock while it awaits payment. */
export const PAYMENT_WINDOW_HOURS = 24;

/** Orders one customer may have awaiting payment at once (stock is held for each). */
export const MAX_OPEN_ORDERS = 2;
