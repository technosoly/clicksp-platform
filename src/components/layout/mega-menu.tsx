"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@/lib/i18n/navigation";
import type { MenuCategory } from "@/modules/catalog/service/storefront";

/**
 * "Product categories" button in the bar under the header. Opens a panel with
 * every root category and its children; hover opens it on desktop, a tap
 * toggles it on phones, Escape or a click outside closes it. With no
 * categories yet it shows a short note instead of an empty panel.
 */
export function MegaMenu({ categories, label, empty, allLabel }: { categories: MenuCategory[]; label: string; empty: string; allLabel: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // A mouse opens the panel on hover; the click that follows must not close it again.
  const openedByHover = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const onEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    openedByHover.current = true;
    setOpen(true);
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    openedByHover.current = false;
    setOpen(false);
  };
  const toggle = () => {
    if (openedByHover.current) {
      openedByHover.current = false;
      setOpen(true);
      return;
    }
    setOpen((v) => !v);
  };

  return (
    <div ref={root} className="shrink-0" onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-white/10 aria-expanded:bg-white/10"
        data-testid="mega-menu-toggle"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        {label}
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-y bg-card text-card-foreground shadow-lg"
        data-testid="mega-menu-panel"
      >
        <div className="mx-auto max-h-[70dvh] max-w-6xl overflow-y-auto px-4 py-5">
          {categories.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="mega-menu-empty">
              {empty}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link href={`/c/${c.slug}`} onClick={() => setOpen(false)} className="font-bold text-foreground hover:text-primary" data-testid="mega-menu-category">
                    {c.name}
                  </Link>
                  {c.children.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {c.children.map((s) => (
                        <li key={s.id}>
                          <Link href={`/c/${s.slug}`} onClick={() => setOpen(false)} className="text-sm text-muted-foreground hover:text-primary">
                            {s.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <Link href="/shop" onClick={() => setOpen(false)} className="mt-5 inline-flex text-sm font-semibold text-primary hover:underline">
            {allLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
