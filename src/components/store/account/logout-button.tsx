"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useFormStatus } from "react-dom";
import { customerLogoutAction } from "@/modules/identity/api/customer-actions";

function ConfirmButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-destructive px-4 font-bold text-white shadow-md shadow-destructive/25 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-70 active:scale-95"
      data-testid="logout-confirm"
    >
      {pending ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : null}
      {pending ? pendingLabel : label}
    </button>
  );
}

/**
 * A sign-out button that first asks «Are you sure?» in a themed box. The box
 * is rendered under <body> so it shows even when the button sits in the
 * header's hover menu (which hides itself once the pointer leaves).
 */
export function LogoutButton({ locale, className, testId, children }: { locale: string; className: string; testId: string; children: ReactNode }) {
  const t = useTranslations("AccountPanel.logoutConfirm");
  const dialog = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  // Portals need document.body, which exists only after hydration.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={className} data-testid={testId}>
        {children}
      </button>
      {mounted
        ? createPortal(
            <dialog
              ref={dialog}
              onClick={(e) => {
                if (e.target === e.currentTarget) e.currentTarget.close();
              }}
              aria-labelledby="logout-confirm-title"
              className="order-dialog m-auto w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-transparent p-0 text-start backdrop:bg-brand-charcoal/60 backdrop:backdrop-blur-sm"
              data-testid="logout-dialog"
            >
              <div className="relative bg-card p-6 text-center">
                <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-l from-brand-orange to-destructive" aria-hidden="true" />
                <span className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
                    <path d="M15 8l4 4-4 4M19 12H9" />
                  </svg>
                </span>
                <h2 id="logout-confirm-title" className="text-lg font-extrabold text-brand-charcoal">
                  {t("title")}
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{t("body")}</p>
                <form action={customerLogoutAction} className="mt-6 flex gap-3">
                  <input type="hidden" name="locale" value={locale} />
                  <ConfirmButton label={t("confirm")} pendingLabel={t("leaving")} />
                  <button
                    type="button"
                    onClick={() => dialog.current?.close()}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border bg-background px-4 font-semibold transition duration-200 hover:-translate-y-0.5 hover:border-brand-orange/60 hover:text-brand-orange-strong active:scale-95"
                    data-testid="logout-cancel"
                  >
                    {t("cancel")}
                  </button>
                </form>
              </div>
            </dialog>,
            document.body,
          )
        : null}
    </>
  );
}
