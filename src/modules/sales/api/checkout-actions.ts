"use server";

import { refresh } from "next/cache";
import { isLocale } from "@/lib/i18n/config";
import { redirect } from "@/lib/i18n/navigation";
import { logger } from "@/lib/logger";
import { currentCustomer } from "@/modules/identity/service/current-customer";
import { placeOrder } from "../service/checkout";

export interface CheckoutState {
  /** Translation key under Checkout.errors. */
  error?: string;
}

const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

export async function placeOrderAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const raw = form.get("locale");
  const locale = isLocale(raw) ? raw : "fa";
  const customer = await currentCustomer();
  if (!customer) redirect({ href: "/login?next=/checkout", locale });
  let orderNumber: bigint;
  try {
    const result = await placeOrder(
      customer!,
      {
        recipientName: field(form, "recipientName"),
        delivery: field(form, "delivery"),
        phone: field(form, "phone"),
        provinceCode: field(form, "provinceCode"),
        city: field(form, "city"),
        addressLine: field(form, "addressLine"),
        plaque: field(form, "plaque"),
        unit: field(form, "unit"),
        postalCode: field(form, "postalCode"),
        note: field(form, "note"),
        saveAddress: form.get("saveAddress") === "on",
      },
      locale === "en" ? "en" : "fa",
    );
    if (result.status === "invalid") return { error: result.field };
    if (result.status !== "ok") return { error: result.status };
    orderNumber = result.orderNumber;
  } catch (error) {
    logger.error("Placing an order failed", { error: String(error) });
    return { error: "unexpected" };
  }
  // The cart is now empty: refresh the header's count along with the page.
  refresh();
  redirect({ href: `/account/orders/${orderNumber}`, locale });
  return {};
}
