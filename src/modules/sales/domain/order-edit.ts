/**
 * What an admin may correct on an order (order.edit): the customer's name
 * and mobile, the delivery method, the delivery address and the customer's
 * note. Never the lines, prices, totals, status or the customer account: the
 * database freezes amounts once an order is paid, and status moves only
 * through payment, fulfilment and cancellation.
 */
import { z } from "zod";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";
import { accountAddressSchema, phoneSchema } from "./checkout-input";
import { isDeliveryMethod, type DeliveryMethod } from "./delivery";

const text = (min: number, max: number, error: string) => z.string().transform((v) => normalizeForStorage(v).trim()).pipe(z.string().min(min, error).max(max, error));
const optional = (max: number, error: string) => z.string().transform((v) => normalizeForStorage(toEnDigits(v)).trim() || null).pipe(z.string().max(max, error).nullable());

const headerSchema = z.object({
  customerName: text(2, 160, "invalid_name"),
  customerPhone: phoneSchema,
  delivery: z.string().refine(isDeliveryMethod, "choose_delivery").transform((v) => v as DeliveryMethod),
  note: optional(1000, "invalid_note"),
});

const recipientSchema = z.object({
  recipientName: text(2, 160, "invalid_name"),
  recipientPhone: phoneSchema,
});

export interface OrderEditInput {
  customerName: string;
  customerPhone: string;
  delivery: string;
  note: string;
  recipientName: string;
  recipientPhone: string;
  provinceCode: string;
  city: string;
  addressLine: string;
  plaque: string;
  unit: string;
  postalCode: string;
}

export type OrderEditData = z.output<typeof headerSchema> & {
  /** Null for pickup: the order's earlier address is kept as it was. */
  address: (z.output<typeof recipientSchema> & z.output<typeof accountAddressSchema>) | null;
};

/** Validates an admin's order edit; the address is checked only for shipping. */
export function parseOrderEdit(input: OrderEditInput): { success: true; data: OrderEditData } | { success: false; field: string } {
  const header = headerSchema.safeParse(input);
  if (!header.success) return { success: false, field: String(header.error.issues[0]?.message ?? "invalid") };
  if (header.data.delivery === "pickup") return { success: true, data: { ...header.data, address: null } };
  const recipient = recipientSchema.safeParse(input);
  if (!recipient.success) return { success: false, field: String(recipient.error.issues[0]?.message ?? "invalid") };
  const address = accountAddressSchema.safeParse(input);
  if (!address.success) return { success: false, field: String(address.error.issues[0]?.message ?? "invalid_address") };
  return { success: true, data: { ...header.data, address: { ...recipient.data, ...address.data } } };
}
