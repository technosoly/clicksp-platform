"use client";

import { useEffect } from "react";
import { Link } from "@/lib/i18n/navigation";

/** Print / save-as-PDF bar above the invoice (hidden on paper); opens the print window by itself when asked to. */
export function PrintToolbar({ autoPrint, printLabel, hint, backLabel }: { autoPrint: boolean; printLabel: string; hint: string; backLabel: string }) {
  useEffect(() => {
    if (!autoPrint) return;
    // Let the font and logo finish loading so the PDF has them.
    const timer = window.setTimeout(() => void document.fonts.ready.then(() => window.print()), 300);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);
  return (
    <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 px-4 print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-95"
        data-testid="invoice-print"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 8V3.5h10V8M7 17H4.5v-7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7H17" />
          <rect x="7" y="14" width="10" height="6.5" rx="1" />
        </svg>
        {printLabel}
      </button>
      <span className="text-xs text-muted-foreground">{hint}</span>
      <Link href="/account#orders" className="ms-auto text-sm underline">
        {backLabel}
      </Link>
    </div>
  );
}
