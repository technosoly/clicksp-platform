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
  children: { id: string; name: string; slug: string; allLabel: string; openLabel: string; count: string | null; children: { id: string; name: string; slug: string }[] }[];
};

const chevron = (open: boolean, small = false) => (
  <span
    className={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-300",
      small ? "size-6" : "size-8",
      open ? "rotate-180 bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary",
    )}
  >
    <svg aria-hidden="true" viewBox="0 0 24 24" className={small ? "size-3.5" : "size-4"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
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

type Sub = Item["children"][number];

/** Opens and closes in place with a smooth height animation (rows 0fr → 1fr). */
function Panel({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  return (
    <div id={id} className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

const leafLink =
  "flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm transition-[color,border-color,background-color,transform] hover:border-primary/50 hover:bg-primary/5 hover:text-primary active:scale-[0.98] active:bg-accent";

/**
 * A subcategory that has its own children: a full-width row that opens in
 * place, under it a link to all of it and its children, in the same style
 * one size smaller.
 */
function SubAccordion({ sub, open, onToggle, panelId }: { sub: Sub; open: boolean; onToggle: () => void; panelId: string }) {
  return (
    <li className={cn("col-span-2 overflow-hidden rounded-xl border bg-background transition-[border-color,box-shadow] duration-300", open && "border-primary/50 shadow-sm ring-1 ring-primary/15")}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={sub.openLabel}
        onClick={onToggle}
        className={cn(
          "group flex min-h-11 w-full items-center gap-2 px-3 py-2 text-start text-sm transition-colors active:bg-accent",
          open ? "bg-primary/5 font-semibold text-primary" : "hover:bg-primary/5 hover:text-primary",
        )}
        data-testid="mobile-subcategory-toggle"
      >
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full transition-colors", open ? "bg-primary" : "bg-primary/60")} />
        <span className="min-w-0 flex-1 leading-snug break-words">{sub.name}</span>
        {sub.count ? <span className="text-xs text-muted-foreground tabular-nums">{sub.count}</span> : null}
        {chevron(open, true)}
      </button>
      <Panel id={panelId} open={open}>
        <ul className="grid grid-cols-2 gap-2 border-t border-dashed bg-muted/30 p-2.5" data-testid="mobile-subcategory-children">
          <li className="col-span-2">
            <Link
              href={`/c/${sub.slug}`}
              className="flex min-h-10 items-center justify-center rounded-lg border border-primary/40 bg-background px-3 text-sm font-semibold text-primary transition-[background-color,color,transform] hover:bg-primary hover:text-primary-foreground active:scale-[0.98]"
            >
              {sub.allLabel}
            </Link>
          </li>
          {sub.children.map((g) => (
            <li key={g.id}>
              <Link href={`/c/${g.slug}`} className={cn(leafLink, "min-h-10 rounded-lg")}>
                <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-primary/70" />
                <span className="min-w-0 leading-snug break-words">{g.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </li>
  );
}

/**
 * Category cards; one open at a time, opening in place with a smooth height
 * animation. A subcategory with its own children opens in place inside the
 * card the same way (one open at a time there too).
 */
export function CategoryAccordion({ items }: { items: Item[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [openSub, setOpenSub] = useState<string | null>(null);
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
                className="group flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-[border-color,background-color,box-shadow,transform] hover:border-primary/40 hover:shadow-md active:scale-[0.99] active:bg-accent"
                data-testid="mobile-category"
              >
                {badge(item, false)}
                <span className="min-w-0 flex-1 leading-snug font-semibold break-words">{item.name}</span>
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
              onClick={() => {
                setOpen(on ? null : item.id);
                setOpenSub(null);
              }}
              className={cn("group flex min-h-16 w-full items-center gap-3 p-3 text-start transition-colors", on ? "bg-primary/5" : "hover:bg-primary/5 active:bg-accent")}
              data-testid="mobile-category"
            >
              {badge(item, on)}
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold break-words">{item.name}</span>
                {item.count ? <span className="block text-xs text-muted-foreground">{item.count}</span> : null}
              </span>
              {chevron(on)}
            </button>
            <Panel id={panelId} open={on}>
              <ul className="grid grid-cols-2 gap-2 border-t border-dashed p-3" data-testid="mobile-subcategories">
                <li className="col-span-2">
                  <Link
                    href={`/c/${item.slug}`}
                    className="flex min-h-11 items-center justify-center rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
                  >
                    {item.allLabel}
                  </Link>
                </li>
                {item.children.map((s) =>
                  s.children.length > 0 ? (
                    <SubAccordion
                      key={s.id}
                      sub={s}
                      open={openSub === s.id}
                      onToggle={() => setOpenSub(openSub === s.id ? null : s.id)}
                      panelId={`${base}-${item.id}-${s.id}`}
                    />
                  ) : (
                    <li key={s.id}>
                      <Link href={`/c/${s.slug}`} className={leafLink}>
                        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
                        <span className="min-w-0 leading-snug break-words">{s.name}</span>
                      </Link>
                    </li>
                  ),
                )}
              </ul>
            </Panel>
          </li>
        );
      })}
    </ul>
  );
}
