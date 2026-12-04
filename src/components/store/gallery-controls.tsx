import { cn } from "@/lib/utils/cn";

/** Chevron pointing to the inline start (right in Persian, left in English). */
export function ChevronStart({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={cn("ltr:-scale-x-100", className)}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** Chevron pointing to the inline end (left in Persian, right in English). */
export function ChevronEnd({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={cn("rtl:-scale-x-100", className)}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export const arrowButton =
  "flex items-center justify-center rounded-full border border-white/60 bg-background/85 text-foreground shadow-md backdrop-blur transition-all duration-200 hover:scale-110 hover:border-brand-orange-strong hover:bg-brand-orange-strong hover:text-white hover:shadow-lg hover:shadow-brand-orange/30 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
