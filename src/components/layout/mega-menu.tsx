"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@/lib/i18n/navigation";
import type { MenuCategory } from "@/modules/catalog/service/storefront";
import { CategoryIcon } from "./category-icon";

/**
 * "Product categories" button: a slim bar across the width of the bar under
 * the header (hover shine, press feedback, chevron turning while open). Opens a panel with
 * every root category as its own box (icon, name, its subcategories, and an
 * "all in …" link; a box with no subcategories yet says they are coming); hover opens it on desktop, a tap
 * toggles it on phones, Escape or a click outside closes it. With no
 * categories yet it shows a short note instead of an empty panel. It holds
 * categories only: Shop / About / Contact stay in the top bar.
 */
export function MegaMenu({ categories, label, empty, soon, allLabels }: { categories: MenuCategory[]; label: string; empty: string; soon: string; allLabels: Record<string, string> }) {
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
    <div ref={root} className="min-w-0 flex-1" onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="group/toggle relative flex h-8 w-full items-center gap-2.5 overflow-hidden rounded-md border border-brand-orange/60 bg-linear-to-l from-brand-orange-strong via-brand-orange-strong to-brand-orange px-4 text-[13px] font-semibold tracking-wide text-white shadow-sm shadow-brand-charcoal/20 transition duration-200 ltr:bg-linear-to-r hover:border-brand-orange hover:shadow-md hover:shadow-brand-orange/30 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange active:scale-[0.995] active:brightness-95 aria-expanded:border-white/30 aria-expanded:brightness-105"
        data-testid="mega-menu-toggle"
      >
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -start-1/3 w-1/3 bg-linear-to-l from-transparent via-white/20 to-transparent opacity-0 transition-all duration-700 group-hover/toggle:start-full group-hover/toggle:opacity-100" />
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        {label}
        <span aria-hidden="true" className="mx-1 h-px flex-1 bg-white/25" />
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5 shrink-0 transition-transform duration-200 group-aria-expanded/toggle:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-y bg-background text-foreground shadow-lg"
        data-testid="mega-menu-panel"
      >
        <div className="mx-auto max-h-[70dvh] max-w-6xl overflow-y-auto px-4 py-5">
          {categories.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="mega-menu-empty">
              {empty}
            </p>
          ) : (
            <ul className="grid grid-cols-3 gap-4">
              {categories.map((c) => (
                <li
                  key={c.id}
                  className="group/box flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand-orange hover:shadow-xl hover:shadow-brand-charcoal/10"
                  data-testid="mega-menu-box"
                >
                  <Link
                    href={`/c/${c.slug}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 bg-brand-charcoal px-4 py-3 font-bold text-brand-offwhite transition-colors duration-200 group-hover/box:bg-brand-orange-strong group-hover/box:text-white"
                    data-testid="mega-menu-category"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 transition duration-200 group-hover/box:scale-110 group-hover/box:bg-white/20">
                      <CategoryIcon name={c.name} slug={c.slug} className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 transition-transform duration-200 rtl:-scale-x-100 group-hover/box:translate-x-0.5 rtl:group-hover/box:-translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </Link>
                  <div className="flex flex-1 flex-col p-3">
                    {c.children.length > 0 ? (
                      <ul className="space-y-1">
                        {c.children.map((s) => (
                          <li key={s.id}>
                            <Link
                              href={`/c/${s.slug}`}
                              onClick={() => setOpen(false)}
                              className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition duration-150 hover:bg-brand-orange/10 hover:text-brand-orange-strong"
                              data-testid="mega-menu-subcategory"
                            >
                              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current opacity-60" />
                              {s.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground" data-testid="mega-menu-no-subcategories">
                        {soon}
                      </p>
                    )}
                    <Link
                      href={`/c/${c.slug}`}
                      onClick={() => setOpen(false)}
                      className="mt-3 inline-flex min-h-9 items-center justify-center rounded-lg border border-brand-orange/40 px-3 text-sm font-semibold text-brand-orange-strong transition duration-200 hover:bg-brand-orange-strong hover:text-white"
                    >
                      {allLabels[c.id] ?? c.name}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
