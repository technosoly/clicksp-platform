"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Link } from "@/lib/i18n/navigation";
import { orderDetailsAction } from "@/modules/sales/api/account-actions";
import type { InvoiceData } from "@/modules/sales/api/invoice";
import { InvoiceSheet } from "./invoice-sheet";

/**
 * «View order details» at the end of an order row: loads the order (the
 * server checks it is the customer's own) and shows its invoice or
 * pro-forma in a popup, with print / save-as-PDF.
 */
export function OrderDetailsButton({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations("AccountPanel.orders");
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<InvoiceData | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, start] = useTransition();

  const open = () => {
    setFailed(false);
    if (data) {
      dialog.current?.showModal();
      return;
    }
    start(async () => {
      try {
        const result = await orderDetailsAction(locale, orderNumber);
        if (!result) throw new Error("not found");
        setData(result);
        dialog.current?.showModal();
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        disabled={loading}
        className="group inline-flex min-h-10 items-center gap-2 rounded-xl border border-brand-orange/40 bg-brand-orange/5 px-3.5 text-sm font-semibold text-brand-orange-strong transition duration-200 hover:-translate-y-0.5 hover:border-brand-orange hover:bg-brand-orange hover:text-white hover:shadow-md hover:shadow-brand-orange/20 disabled:opacity-70 active:scale-95"
        data-testid="account-order-details"
      >
        {loading ? (
          <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4.5 transition-transform duration-200 group-hover:scale-110" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
        {loading ? t("loading") : t("details")}
      </button>
      {failed ? (
        <p role="alert" className="basis-full text-xs text-destructive">
          {t("loadError")}
        </p>
      ) : null}
      <dialog
        ref={dialog}
        onClick={(e) => {
          // A click on the backdrop (outside the box) closes it.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="order-dialog max-h-[94dvh] w-full max-w-none overflow-hidden rounded-t-3xl bg-transparent p-0 text-start backdrop:bg-brand-charcoal/60 backdrop:backdrop-blur-sm max-sm:mx-0 max-sm:mb-0 max-sm:mt-auto sm:m-auto sm:max-h-[92dvh] sm:w-[min(56rem,calc(100vw-1.5rem))] sm:rounded-3xl"
        aria-label={data ? data.orderNumberDisplay : undefined}
        data-testid="account-order-dialog"
      >
        {data ? (
          <div className="flex max-h-[94dvh] flex-col bg-card pb-[env(safe-area-inset-bottom)] sm:max-h-[92dvh] sm:pb-0">
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2.5 sm:px-6 sm:py-3">
              <a
                href={`/${locale}/account/orders/${orderNumber}/invoice?print=1`}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold sm:px-4 text-primary-foreground shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-95"
                data-testid="account-order-print"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 8V3.5h10V8M7 17H4.5v-7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7H17" />
                  <rect x="7" y="14" width="10" height="6.5" rx="1" />
                </svg>
                {t("print")}
              </a>
              {data.status === "unpaid" ? (
                <Link href={`/account/orders/${orderNumber}`} className="inline-flex min-h-10 items-center rounded-xl border px-3 text-xs font-medium transition hover:bg-accent active:scale-95 sm:text-sm">
                  {t("openOrder")}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="ms-auto inline-flex size-10 items-center justify-center rounded-xl transition duration-200 hover:rotate-90 hover:bg-destructive/10 hover:text-destructive active:scale-90"
                aria-label={t("close")}
                data-testid="account-order-close"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain p-3 sm:p-6">
              <InvoiceSheet data={data} />
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
