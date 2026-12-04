import "server-only";
import { getTranslations } from "next-intl/server";
import { siteWording } from "@/components/layout/site-wording";
import { formatCount } from "@/lib/i18n/numbers";
import { formatMoney } from "@/lib/money";
import { toFaDigits } from "@/lib/persian-text";
import type { CurrentCustomer } from "@/modules/identity/service/current-customer";
import { myOrderPayments } from "@/modules/payments/service/gateway";
import { displayPhone } from "@/modules/settings/domain/contact-info";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { shopContactInfo } from "@/modules/settings/service/contact-info";
import { provinceName } from "@/modules/shipping/service/provinces";
import { documentKind, panelStatus, type PanelStatus } from "../domain/account-status";
import { myOrder } from "../service/checkout";

/**
 * Everything the order popup and the printable invoice show, already
 * formatted (money through src/lib/money, Jalali dates in Tehran time,
 * Persian digits). The store's letterhead uses the Contact page details
 * only: phones, WhatsApp, Instagram and the written address (never the map).
 */
export interface InvoiceData {
  kind: "invoice" | "proforma";
  orderNumber: string;
  orderNumberDisplay: string;
  date: string;
  status: PanelStatus;
  store: { name: string; phones: string[]; whatsapp: string | null; instagram: string | null; address: string | null };
  customer: { name: string; phone: string; address: string | null; postalCode: string | null };
  items: { title: string; sku: string; quantity: string; unitPrice: string; lineTotal: string }[];
  totals: { subtotal: string; discount: string | null; shippingMethod: string | null; shipping: string | null; tax: string | null; total: string };
  paymentReference: string | null;
  note: string | null;
}

/** Tehran date and time of an order, Jalali in Persian. */
export function orderDateTime(at: Date, locale: "fa" | "en"): string {
  return new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-ca-persian" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(at);
}

export const orderNumberDisplay = (n: bigint, locale: "fa" | "en") => formatCount(Number(n), locale).replace(/[٬,]/g, "");

export async function buildInvoice(customer: CurrentCustomer, orderNumber: string, locale: "fa" | "en"): Promise<InvoiceData | null> {
  const order = await myOrder(customer, orderNumber);
  if (!order) return null;
  const [unit, contact, site, payments, d] = await Promise.all([getDisplayUnit(), shopContactInfo(), siteWording(locale), myOrderPayments(customer, orderNumber), getTranslations({ locale, namespace: "Delivery" })]);
  const money = (v: bigint) => formatMoney(v, { locale, unit });
  const digits = (s: string) => (locale === "fa" ? toFaDigits(s) : s);
  const phone = (p: string) => digits(displayPhone(p));
  // A pickup order may still carry an address an admin entered before switching it.
  const address = order.deliveryMethod === "pickup" ? undefined : order.addresses[0];
  const method = order.shippingMethod?.translations.find((x) => x.locale === locale) ?? order.shippingMethod?.translations[0];
  const storeAddress = (locale === "en" && contact.address.en ? contact.address.en : contact.address.fa).trim();
  const sep = locale === "fa" ? "، " : ", ";
  const reference = payments?.payments.find((p) => p.status === "succeeded")?.reference ?? null;
  return {
    kind: documentKind(order),
    orderNumber: order.orderNumber.toString(),
    orderNumberDisplay: orderNumberDisplay(order.orderNumber, locale),
    date: orderDateTime(order.placedAt, locale),
    status: panelStatus(order.status),
    store: {
      name: site.name,
      phones: contact.phones.map(phone),
      whatsapp: contact.whatsapp ? phone(contact.whatsapp) : null,
      instagram: contact.instagram || null,
      address: storeAddress || null,
    },
    customer: {
      name: address?.recipientName ?? (customer.name || ""),
      phone: phone(address?.phone ?? customer.phone),
      address: address
        ? [address.provinceCode ? provinceName(address.provinceCode, locale) : address.province, address.city, address.addressLine, address.plaque ? digits(address.plaque) : null, address.unit ? digits(address.unit) : null]
            .filter(Boolean)
            .join(sep)
        : null,
      postalCode: address?.postalCode ? digits(address.postalCode) : null,
    },
    items: order.items.map((i) => ({
      title: (locale === "en" ? i.titleEn : null) ?? i.titleFa,
      sku: i.sku,
      quantity: formatCount(i.quantity, locale),
      unitPrice: money(i.unitPrice),
      lineTotal: money(i.lineTotal),
    })),
    totals: {
      subtotal: money(order.subtotal),
      discount: order.discountTotal > 0n ? money(order.discountTotal) : null,
      shippingMethod: order.deliveryMethod ? d(`methods.${order.deliveryMethod}`) : (method?.name ?? null),
      shipping: order.shippingTotal > 0n ? money(order.shippingTotal) : order.deliveryMethod ? d(`cost.${order.deliveryMethod}`) : null,
      tax: order.taxTotal > 0n ? money(order.taxTotal) : null,
      total: money(order.grandTotal),
    },
    paymentReference: reference,
    note: order.customerNote,
  };
}
