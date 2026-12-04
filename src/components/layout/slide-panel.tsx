"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";

/** Panels that slide in over the page: the phone menu, the phone categories sheet and the cart drawer. */
export type PanelName = "menu" | "categories" | "cart" | "filters";

const EVENT = "clicksp:panel";

/** Opens one panel (and closes any other); null closes them all. */
export function openPanel(name: PanelName | null) {
  window.dispatchEvent(new CustomEvent<PanelName | null>(EVENT, { detail: name }));
}

/**
 * A side panel over a dark backdrop. "start" slides in from the right in
 * Persian (left in English), "end" from the left in Persian. Closes on the
 * backdrop, the close button, Escape, or when the page changes. "bottom" is a
 * full-width sheet that rises from the bottom of the screen. A translucent
 * panel lets the page show faintly through it (the phone menu).
 */
export function SlidePanel({ name, side, label, closeLabel, title, footer, children, testId, translucent = false }: {
  name: PanelName;
  side: "start" | "end" | "bottom";
  label: string;
  closeLabel: string;
  title: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** About 30% see-through, over a lighter backdrop, so the page shows faintly behind the panel. */
  translucent?: boolean;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onPanel = (e: Event) => setOpen((e as CustomEvent<PanelName | null>).detail === name);
    window.addEventListener(EVENT, onPanel);
    return () => window.removeEventListener(EVENT, onPanel);
  }, [name]);

  // A new page closes the panel (state adjusted during render, not in an effect).
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  // A link to the page already shown changes nothing, so close on any link tap.
  const closeOnLink = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a")) setOpen(false);
  };
  const hidden =
    side === "bottom" ? "translate-y-full" : side === "start" ? "ltr:-translate-x-full rtl:translate-x-full" : "ltr:translate-x-full rtl:-translate-x-full";
  const placement =
    side === "bottom"
      ? "inset-x-0 bottom-0 h-[90dvh] w-full rounded-t-3xl"
      : cn("inset-y-0 w-[85%] max-w-sm", side === "start" ? "start-0" : "end-0");
  return (
    <div className={cn("fixed inset-0 z-50", open ? "" : "pointer-events-none")} aria-hidden={!open} data-testid={testId}>
      <div
        className={cn("absolute inset-0 transition-opacity duration-300", translucent ? "bg-black/25" : "bg-black/55", open ? "opacity-100" : "opacity-0")}
        onClick={() => setOpen(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        inert={!open}
        className={cn(
          "absolute flex flex-col overflow-hidden text-foreground shadow-2xl transition-[transform,visibility] duration-300 ease-out",
          translucent ? "bg-background/70 backdrop-blur-[3px]" : "bg-background",
          placement,
          open ? "visible translate-x-0 translate-y-0" : `invisible ${hidden}`,
        )}
      >
        {side === "bottom" ? <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted-foreground/30" /> : null}
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0 font-bold">{title}</div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md hover:bg-accent"
            aria-label={closeLabel}
            data-testid={testId ? `${testId}-close` : undefined}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" onClick={closeOnLink}>
          {children}
        </div>
        {footer ? <div onClick={closeOnLink} className="border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div> : null}
      </div>
    </div>
  );
}

/**
 * Opens a panel. With an href it is a real link, so without JavaScript (or
 * with a modifier key) it still goes to the full page.
 */
export function PanelTrigger({ panel, href, className, label, children, testId }: {
  panel: PanelName;
  href?: string;
  className?: string;
  label?: string;
  children: ReactNode;
  testId?: string;
}) {
  if (href) {
    return (
      <Link
        href={href}
        className={className}
        aria-label={label}
        data-testid={testId}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          openPanel(panel);
        }}
      >
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={className} aria-label={label} aria-haspopup="dialog" data-testid={testId} onClick={() => openPanel(panel)}>
      {children}
    </button>
  );
}
