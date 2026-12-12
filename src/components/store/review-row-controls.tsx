"use client";

import { useTranslations } from "next-intl";
import { arrowButton, ChevronEnd, ChevronStart } from "./gallery-controls";
import { cn } from "@/lib/utils/cn";

/**
 * Previous / next buttons for the horizontal row of reviews (for mouse users;
 * phones swipe). Scrolls by about one card toward the inline start or end, so
 * "next" goes left in Persian and right in English.
 */
export function ReviewRowControls({ targetId }: { targetId: string }) {
  const t = useTranslations("Reviews");
  const scroll = (toEnd: boolean) => {
    const row = document.getElementById(targetId);
    if (!row) return;
    const rtl = getComputedStyle(row).direction === "rtl";
    const step = Math.max(240, Math.round(row.clientWidth * 0.8));
    row.scrollBy({ left: (toEnd ? 1 : -1) * (rtl ? -step : step), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className="hidden gap-2 sm:flex">
      <button type="button" onClick={() => scroll(false)} className={cn(arrowButton, "size-9")} aria-label={t("previous")} aria-controls={targetId}>
        <ChevronStart className="size-4" />
      </button>
      <button type="button" onClick={() => scroll(true)} className={cn(arrowButton, "size-9")} aria-label={t("next")} aria-controls={targetId}>
        <ChevronEnd className="size-4" />
      </button>
    </div>
  );
}
