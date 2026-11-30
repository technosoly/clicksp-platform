"use client";

import { useId, useState, type ReactNode } from "react";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";

type Item = {
  id: string;
  name: string;
  slug: string;
  icon: ReactNode;
  hasImage: boolean;
  count: string | null;
  allLabel: string;
  children: { id: string; name: string; slug: string }[];
};

const chevron = (open: boolean) => (
  <span
    className={cn(
      "inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-300",
      open ? "rotate-180 bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
    )}
  >
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  </span>
);

const arrow = (
  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 6 6 6-6 6" />
    </svg>
  </span>
);

/** Category cards; one open at a time, opening with a smooth height animation. */
export function CategoryAccordion({ items }: { items: Item[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  const badge = (item: Item, on: boolean) => (
    <span
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl transition-colors duration-300",
        item.hasImage ? "bg-muted" : on ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
      )}
    >
      {item.icon}
    </span>
  );
  return (
    <ul className="space-y-3" data-testid="mobile-categories-list">
      {items.map((item) => {
        if (item.children.length === 0) {
          return (
            <li key={item.id}>
              <Link
                href={`/c/${item.slug}`}
                className="flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-colors active:bg-accent"
                data-testid="mobile-category"
              >
                {badge(item, false)}
                <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>
                {arrow}
              </Link>
            </li>
          );
        }
        const on = open === item.id;
        const panelId = `${base}-${item.id}`;
        return (
          <li
            key={item.id}
            className={cn(
              "overflow-hidden rounded-2xl border bg-card shadow-sm transition-[border-color,box-shadow] duration-300",
              on && "border-primary/60 shadow-md ring-1 ring-primary/20",
            )}
          >
            <button
              type="button"
              aria-expanded={on}
              aria-controls={panelId}
              onClick={() => setOpen(on ? null : item.id)}
              className={cn("flex min-h-16 w-full items-center gap-3 p-3 text-start transition-colors", on ? "bg-primary/5" : "active:bg-accent")}
              data-testid="mobile-category"
            >
              {badge(item, on)}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.name}</span>
                {item.count ? <span className="block text-xs text-muted-foreground">{item.count}</span> : null}
              </span>
              {chevron(on)}
            </button>
            <div
              id={panelId}
              className={cn("grid transition-[grid-template-rows] duration-300 ease-out", on ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
              inert={!on}
            >
              <div className="min-h-0 overflow-hidden">
                <ul className="grid grid-cols-2 gap-2 border-t border-dashed p-3" data-testid="mobile-subcategories">
                  <li className="col-span-2">
                    <Link
                      href={`/c/${item.slug}`}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"
                    >
                      {item.allLabel}
                    </Link>
                  </li>
                  {item.children.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/c/${s.slug}`}
                        className="flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 text-sm transition-colors hover:border-primary/50 hover:text-primary active:bg-accent"
                      >
                        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
                        <span className="min-w-0 truncate">{s.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
