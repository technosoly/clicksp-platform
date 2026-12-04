"use client";

import { useTranslations } from "next-intl";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.25, strokeLinecap: "round" } as const;

/**
 * − quantity + for choosing how many to add (not yet in the cart). Sends its
 * value as `name` in the surrounding form. Heights match the add button next
 * to it: `card` 2.25rem on phones and 2.5rem from tablets (product cards),
 * `md` 2.5rem, `lg` 3rem (product page).
 */
export function QuantityStepper({
  value,
  min,
  max,
  onChange,
  locale,
  name = "quantity",
  size = "md",
  className,
  testId,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  locale: "fa" | "en";
  name?: string;
  size?: "card" | "md" | "lg";
  className?: string;
  testId?: string;
}) {
  const t = useTranslations("Cart");
  const box = size === "lg" ? "h-12" : size === "card" ? "min-h-9 sm:min-h-10" : "h-10";
  const button = size === "lg" ? "w-11" : size === "card" ? "w-6 sm:w-7" : "w-9";
  const icon = size === "card" ? "size-3.5" : "size-4";
  const step = (by: number) => onChange(Math.min(Math.max(value + by, min), max));
  return (
    <div
      className={cn("inline-flex shrink-0 items-stretch overflow-hidden rounded-lg border border-input bg-background shadow-xs", box, className)}
      dir="ltr"
      role="group"
      aria-label={t("quantity")}
      data-testid={testId}
    >
      <input type="hidden" name={name} value={String(value)} />
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={value <= min}
        aria-label={t("decrease")}
        title={t("decrease")}
        className={cn("inline-flex items-center justify-center text-foreground transition-colors hover:bg-accent hover:text-brand-orange-strong active:scale-90 active:bg-brand-orange/15 disabled:pointer-events-none disabled:opacity-35", button)}
        data-testid={testId ? `${testId}-decrease` : undefined}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className={icon} {...stroke}>
          <path d="M5 12h14" />
        </svg>
      </button>
      <output aria-live="polite" className={cn("flex min-w-8 flex-1 items-center justify-center border-x border-input px-1 text-sm font-bold tabular-nums", size === "lg" && "min-w-10 text-base", size === "card" && "min-w-6 flex-none px-0.5 text-xs sm:min-w-7 sm:text-[13px]")} data-testid={testId ? `${testId}-value` : undefined}>
        {formatCount(value, locale)}
      </output>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={value >= max}
        aria-label={t("increase")}
        title={t("increase")}
        className={cn("inline-flex items-center justify-center text-foreground transition-colors hover:bg-accent hover:text-brand-orange-strong active:scale-90 active:bg-brand-orange/15 disabled:pointer-events-none disabled:opacity-35", button)}
        data-testid={testId ? `${testId}-increase` : undefined}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className={icon} {...stroke}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}
