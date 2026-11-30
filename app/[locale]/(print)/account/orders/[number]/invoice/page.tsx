import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvoiceSheet } from "@/components/store/account/invoice-sheet";
import { PrintToolbar } from "@/components/store/account/print-toolbar";
import { shopLocale } from "@/components/store/shop-locale";
import { redirect } from "@/lib/i18n/navigation";
import { currentCustomer } from "@/modules/identity/service/current-customer";
import { buildInvoice } from "@/modules/sales/api/invoice";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; number: string }>; searchParams: Promise<{ print?: string }> };

/** One lookup per request, shared by the title and the page. */
const invoiceFor = cache(async (number: string, locale: "fa" | "en") => {
  const customer = await currentCustomer();
  return customer ? buildInvoice(customer, number, locale) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, number } = await params;
  const locale = shopLocale(raw);
  const t = await getTranslations({ locale, namespace: "AccountPanel.invoice" });
  const data = await invoiceFor(number, locale);
  // The title is the PDF's suggested file name.
  return { title: { absolute: t("printTitle", { kind: data?.kind === "invoice" ? t("invoice") : t("proforma"), number: data?.orderNumberDisplay ?? number }) }, robots: { index: false } };
}

/**
 * Printable invoice / pro-forma of one of the signed-in customer's own orders
 * (anyone else's is a 404), on its own page without the store header so it
 * prints as a clean A4 sheet; the browser's print window saves it as PDF.
 */
export default async function InvoicePrintPage({ params, searchParams }: Props) {
  const { locale: raw, number } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const customer = await currentCustomer();
  if (!customer) redirect({ href: `/login?next=/account/orders/${encodeURIComponent(number)}/invoice`, locale });
  const data = await invoiceFor(number, locale);
  if (!data) notFound();
  const t = await getTranslations("AccountPanel");
  return (
    <div className="min-h-dvh bg-muted py-3 sm:py-6 print:bg-white print:py-0">
      <PrintToolbar autoPrint={(await searchParams).print === "1"} printLabel={t("orders.print")} hint={t("orders.printHint")} backLabel={t("invoice.back")} />
      <main id="main" className="mx-auto max-w-[210mm] bg-white p-3 shadow-sm sm:rounded-2xl sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <InvoiceSheet data={data} />
      </main>
    </div>
  );
}
