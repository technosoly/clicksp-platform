import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { formatCount } from "@/lib/i18n/numbers";
import type { InvoiceData } from "@/modules/sales/api/invoice";

/**
 * The invoice (paid order) or pro-forma (unpaid order) for one order: the
 * order popup shows it and the print page prints it (A4, saved as PDF from
 * the browser's print window). Letterhead: the logo, the store name and the
 * Contact page details (phones, WhatsApp, Instagram, written address).
 */
export function InvoiceSheet({ data }: { data: InvoiceData }) {
  const t = useTranslations("AccountPanel.invoice");
  const s = useTranslations("AccountPanel.status");
  const locale = useLocale();
  const proforma = data.kind === "proforma";
  const contact: { label: string; value: string; ltr?: boolean }[] = [
    ...data.store.phones.map((p) => ({ label: t("phone"), value: p, ltr: true })),
    ...(data.store.whatsapp ? [{ label: t("whatsapp"), value: data.store.whatsapp, ltr: true }] : []),
    ...(data.store.instagram ? [{ label: t("instagram"), value: `@${data.store.instagram}`, ltr: true }] : []),
  ];
  return (
    <article className="invoice-sheet space-y-4 bg-white text-brand-charcoal sm:space-y-5" data-testid="invoice-sheet" data-kind={data.kind}>
      <header className="overflow-hidden rounded-2xl border border-brand-charcoal/15">
        <div className="flex flex-wrap items-center gap-3 bg-brand-charcoal px-4 py-3 text-brand-offwhite sm:gap-4 sm:px-5 sm:py-4 print:bg-brand-charcoal">
          <Image src="/brand/logo-badge-96.webp" alt="" width={56} height={56} className="size-11 shrink-0 rounded-full bg-white sm:size-14" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold sm:text-xl" data-testid="invoice-store-name">
              {data.store.name}
            </p>
            {data.store.address ? <p className="mt-0.5 text-xs leading-6 text-brand-silver">{data.store.address}</p> : null}
          </div>
          <div className="text-end max-sm:w-full max-sm:text-center">
            <p className={`inline-block rounded-lg px-3 py-1 text-sm sm:text-base font-extrabold ${proforma ? "bg-brand-silver text-brand-charcoal" : "bg-brand-orange text-white"}`} data-testid="invoice-kind">
              {proforma ? t("proforma") : t("invoice")}
            </p>
          </div>
        </div>
        {contact.length > 0 ? (
          <div className="flex flex-wrap gap-x-5 gap-y-1 bg-brand-offwhite px-4 py-2 text-xs sm:px-5">
            {contact.map((c, i) => (
              <span key={i}>
                <span className="text-muted-foreground">{c.label}: </span>
                <span dir={c.ltr ? "ltr" : undefined} className="font-semibold">
                  {c.value}
                </span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="h-1 bg-brand-orange" aria-hidden="true" />
      </header>

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 sm:gap-3">
        {[
          [t("orderNumber"), data.orderNumberDisplay],
          [t("date"), data.date],
          [t("status"), s(data.status)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border px-3 py-2 first:max-sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded-xl border px-3 py-3 text-sm leading-7 sm:px-4">
        <h2 className="mb-1 text-xs font-semibold text-muted-foreground">{t("buyer")}</h2>
        <p className="font-bold">{data.customer.name}</p>
        <p>
          <span className="text-muted-foreground">{t("phone")}: </span>
          <span dir="ltr">{data.customer.phone}</span>
        </p>
        {data.customer.address ? (
          <p>
            <span className="text-muted-foreground">{t("address")}: </span>
            {data.customer.address}
          </p>
        ) : null}
        {data.customer.postalCode ? (
          <p>
            <span className="text-muted-foreground">{t("postalCode")}: </span>
            {data.customer.postalCode}
          </p>
        ) : null}
      </section>

      {/* Phones: one card per item. Wider screens and paper: the table. */}
      <ul className="space-y-2 sm:hidden print:hidden">
        {data.items.map((item, i) => (
          <li key={i} className="rounded-xl border p-3 text-sm">
            <p className="font-medium">
              <span className="me-1 text-muted-foreground">{formatCount(i + 1, locale)}.</span>
              {item.title}
            </p>
            <p dir="ltr" className="text-end text-xs text-muted-foreground">
              {item.sku}
            </p>
            <p className="mt-1.5 flex items-center justify-between gap-2 border-t pt-1.5">
              <span className="text-muted-foreground">
                {item.quantity} × {item.unitPrice}
              </span>
              <span className="font-semibold">{item.lineTotal}</span>
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl border sm:block print:block">
        <table className="w-full border-collapse text-sm" data-testid="invoice-items">
          <thead className="bg-brand-charcoal/5 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t("row")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("item")}</th>
              <th className="px-3 py-2 text-center font-semibold">{t("quantity")}</th>
              <th className="px-3 py-2 text-end font-semibold">{t("unitPrice")}</th>
              <th className="px-3 py-2 text-end font-semibold">{t("lineTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item, i) => (
              <tr key={i} className="border-t align-top">
                <td className="px-3 py-2 text-muted-foreground">{formatCount(i + 1, locale)}</td>
                <td className="px-3 py-2">
                  <span className="block font-medium">{item.title}</span>
                  <span dir="ltr" className="text-xs text-muted-foreground">
                    {item.sku}
                  </span>
                </td>
                <td className="px-3 py-2 text-center">{item.quantity}</td>
                <td className="whitespace-nowrap px-3 py-2 text-end">{item.unitPrice}</td>
                <td className="whitespace-nowrap px-3 py-2 text-end font-semibold">{item.lineTotal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2 text-sm">
          {data.paymentReference ? (
            <p>
              <span className="text-muted-foreground">{t("paymentReference")}: </span>
              <span dir="ltr" className="font-semibold">
                {data.paymentReference}
              </span>
            </p>
          ) : null}
          {data.note ? (
            <p>
              <span className="text-muted-foreground">{t("note")}: </span>
              {data.note}
            </p>
          ) : null}
          {proforma ? <p className="rounded-lg bg-brand-orange/10 px-3 py-2 text-xs leading-6 text-brand-orange-strong">{t("proformaNote")}</p> : null}
        </div>
        <dl className="grid w-full grid-cols-[1fr_auto] sm:max-w-xs gap-x-4 gap-y-1.5 rounded-xl border p-4 text-sm">
          <dt>{t("subtotal")}</dt>
          <dd className="text-end">{data.totals.subtotal}</dd>
          {data.totals.discount ? (
            <>
              <dt>{t("discount")}</dt>
              <dd className="text-end">{data.totals.discount}</dd>
            </>
          ) : null}
          <dt>{data.totals.shippingMethod ? t("shippingVia", { method: data.totals.shippingMethod }) : t("shipping")}</dt>
          <dd className="text-end">{data.totals.shipping ?? t("free")}</dd>
          {data.totals.tax ? (
            <>
              <dt>{t("tax")}</dt>
              <dd className="text-end">{data.totals.tax}</dd>
            </>
          ) : null}
          <dt className="border-t pt-2 font-extrabold">{proforma ? t("total") : t("totalPaid")}</dt>
          <dd className="border-t pt-2 text-end font-extrabold text-brand-orange-strong" data-testid="invoice-total">
            {data.totals.total}
          </dd>
        </dl>
      </div>
      <p className="text-center text-xs text-muted-foreground">{t("thanks")}</p>
    </article>
  );
}
