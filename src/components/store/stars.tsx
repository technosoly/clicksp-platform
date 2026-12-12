import { cn } from "@/lib/utils/cn";

/**
 * Five stars filled to `value` (0-5, halves and tenths shown as a partly
 * filled star). Decorative: pass the spoken rating as `label`. In RTL the
 * row runs right to left, so the filled stars start on the reader's side.
 */
export function Stars({ value, label, className, size = "md" }: { value: number; label?: string; className?: string; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "size-3.5" : size === "lg" ? "size-6" : "size-4.5";
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className={cn("relative inline-block", box)}>
            <svg viewBox="0 0 24 24" className="absolute inset-0 size-full text-muted-foreground/30" fill="currentColor" aria-hidden="true">
              <path d={STAR} />
            </svg>
            {fill > 0 ? (
              // Clipped from the inline start, so a partly filled star fills from the reader's side in both directions.
              <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: `${Math.round(fill * 100)}%` }}>
                <svg viewBox="0 0 24 24" className={cn("absolute inset-y-0 start-0 h-full text-brand-orange", box)} fill="currentColor" aria-hidden="true">
                  <path d={STAR} />
                </svg>
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

export const STAR = "M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5-4.8-4.5 6.5-.8z";
