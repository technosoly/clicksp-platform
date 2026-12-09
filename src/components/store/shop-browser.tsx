"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { openPanel, SlidePanel } from "@/components/layout/slide-panel";
import { formatCount } from "@/lib/i18n/numbers";
import { useRouter } from "@/lib/i18n/navigation";
import { normalizeForSearch } from "@/lib/persian-text";
import { cn } from "@/lib/utils/cn";
import { PRODUCT_GRID_CLASS } from "./grid-class";
import { loadMoreProducts } from "./shop-more-action";
import { activeFilterCount, cleanAmount, SHOP_SORTS, shopFiltersQuery, type ShopFilters, type ShopSort } from "@/modules/catalog/domain/shop-filters";

/**
 * The shop page's filters, sort and pages without reloading the page: each
 * change asks the server for the new results (filtered and sorted there) in
 * the background, puts them in place and updates the address, so the back
 * button and shared links keep working. While the results load, the grid
 * dims under a spinner.
 */

type Go = (next: ShopFilters, opts?: { toTop?: boolean }) => void;

const ShopNav = createContext<{ go: Go; pending: boolean; filters: ShopFilters }>({ go: () => {}, pending: false, filters: { sort: "newest", min: null, max: null, brands: [], models: [], page: 1 } });

export function ShopBrowser({ filters, children }: { filters: ShopFilters; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go: Go = (next, opts) => {
    const query = shopFiltersQuery(next);
    startTransition(() => {
      router.push(query ? `/shop?${query}` : "/shop", { scroll: false });
    });
    if (opts?.toTop) document.getElementById("shop-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return <ShopNav.Provider value={{ go, pending, filters }}>{children}</ShopNav.Provider>;
}

/** The result grid, dimmed with a spinner while new results load. */
export function ShopResults({ children }: { children: ReactNode }) {
  const t = useTranslations("Shop.filters");
  const { pending } = useContext(ShopNav);
  return (
    <div id="shop-results" className="relative min-h-40 scroll-mt-24" aria-busy={pending} data-testid="shop-results">
      <div className={cn("transition-opacity duration-200", pending && "pointer-events-none opacity-45")}>{children}</div>
      {pending ? (
        <div className="pointer-events-none absolute inset-x-0 top-10 flex justify-center" role="status" data-testid="shop-loading">
          <span className="inline-flex items-center gap-2 rounded-full border bg-background/95 px-4 py-2 text-sm font-semibold shadow-lg">
            <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-brand-orange/30 border-t-brand-orange-strong" />
            {t("loading")}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Sort order on phones and tablets (wide screens have it in the sidebar): applied as soon as it is picked. */
export function ShopSortSelect() {
  const t = useTranslations("Shop.filters");
  const { go, filters, pending } = useContext(ShopNav);
  const id = useId();
  // Shows the new choice at once, while its results load.
  const [sort, setSort] = useState(filters.sort);
  const [applied, setApplied] = useState(filters.sort);
  if (applied !== filters.sort) {
    setApplied(filters.sort);
    setSort(filters.sort);
  }
  return (
    <div className="flex items-center gap-2 lg:hidden">
      <label htmlFor={id} className="hidden text-sm text-muted-foreground sm:inline">
        {t("sort")}
      </label>
      <select
        id={id}
        value={sort}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as ShopSort;
          setSort(next);
          go({ ...filters, sort: next, page: 1 });
        }}
        className="h-10 rounded-lg border border-input bg-background ps-3 pe-8 text-sm font-medium shadow-xs transition-colors hover:border-brand-orange/60 focus-visible:border-brand-orange focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid="shop-sort"
      >
        {SHOP_SORTS.map((s) => (
          <option key={s} value={s}>
            {t(`sorts.${s}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The phone and tablet button that opens the filter drawer, with how many filters are on. */
export function ShopFilterButton() {
  const t = useTranslations("Shop.filters");
  const locale = useLocale();
  const { filters } = useContext(ShopNav);
  const count = activeFilterCount(filters);
  return (
    <button
      type="button"
      onClick={() => openPanel("filters")}
      aria-haspopup="dialog"
      className="inline-flex h-10 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-semibold shadow-xs transition-all hover:border-brand-orange/60 hover:text-brand-orange-strong active:scale-[0.98] lg:hidden"
      data-testid="shop-filter-open"
    >
      <FilterIcon />
      {t("open")}
      {count > 0 ? <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-orange-strong px-1.5 text-xs text-white">{formatCount(count, locale)}</span> : null}
    </button>
  );
}

function FilterIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-4">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

export interface FilterPanelProps {
  brands: { id: string; name: string }[];
  models: { id: string; name: string }[];
  /** Cheapest and dearest prices, formatted without the unit, for the placeholders. */
  range: { min: string; max: string } | null;
  unitLabel: string;
}

/** Groups typed digits in threes for reading (text only; the amount is sent as plain digits). */
const grouped = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function FilterForm({ brands, models, range, unitLabel, formId, onApplied }: FilterPanelProps & { formId: string; onApplied?: () => void }) {
  const t = useTranslations("Shop.filters");
  const { go, filters } = useContext(ShopNav);
  const [min, setMin] = useState(filters.min ?? "");
  const [max, setMax] = useState(filters.max ?? "");
  const [chosenBrands, setBrands] = useState<string[]>(filters.brands);
  const [chosenModels, setModels] = useState<string[]>(filters.models);

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    go({ ...filters, min: cleanAmount(min), max: cleanAmount(max), brands: chosenBrands, models: chosenModels, page: 1 }, { toTop: true });
    onApplied?.();
  };
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const priceInput = (value: string, set: (v: string) => void, label: string, placeholder: string | undefined, testId: string) => (
    <label className="flex items-center gap-2">
      <span className="min-w-11 shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="flex h-9 min-w-0 flex-1 items-center rounded-lg border border-input bg-background shadow-xs transition-colors focus-within:border-brand-orange focus-within:ring-2 focus-within:ring-ring/40 hover:border-brand-orange/60">
        <input
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          value={value ? grouped(value) : ""}
          placeholder={placeholder}
          onChange={(e) => set(cleanAmount(e.target.value) ?? "")}
          className="h-full w-full min-w-0 bg-transparent px-2.5 text-start text-[13px] tabular-nums outline-none placeholder:text-muted-foreground/60"
          data-testid={testId}
        />
        <span className="shrink-0 pe-2.5 text-[11px] text-muted-foreground">{unitLabel}</span>
      </span>
    </label>
  );

  const checklist = (title: string, searchLabel: string, options: { id: string; name: string }[], chosen: string[], set: (v: string[]) => void, testId: string) =>
    options.length > 0 ? (
      <OptionChecklist title={title} searchLabel={searchLabel} options={options} chosen={chosen} onToggle={(id) => toggle(chosen, set, id)} testId={testId} />
    ) : null;

  return (
    <form id={formId} onSubmit={apply} className="space-y-4" data-testid="shop-filter-form">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-bold">{t("price")}</legend>
        <div className="space-y-2">
          {priceInput(min, setMin, t("min"), range?.min, "filter-min")}
          {priceInput(max, setMax, t("max"), range?.max, "filter-max")}
        </div>
      </fieldset>
      {checklist(t("brand"), t("brandSearch"), brands, chosenBrands, setBrands, "filter-brands")}
      {checklist(t("model"), t("modelSearch"), models, chosenModels, setModels, "filter-models")}
    </form>
  );
}

/**
 * Brand or model tick boxes with a search box above them: typing narrows the
 * list (letters normalized, so ی/ي and ک/ك match); ticked ones always stay.
 */
function OptionChecklist({
  title,
  searchLabel,
  options,
  chosen,
  onToggle,
  testId,
}: {
  title: string;
  searchLabel: string;
  options: { id: string; name: string }[];
  chosen: string[];
  onToggle: (id: string) => void;
  testId: string;
}) {
  const t = useTranslations("Shop.filters");
  const [query, setQuery] = useState("");
  const q = normalizeForSearch(query);
  const shown = q ? options.filter((o) => chosen.includes(o.id) || normalizeForSearch(o.name).includes(q)) : options;
  return (
    <fieldset className="space-y-2 border-t pt-4" data-testid={testId}>
      <legend className="mb-2 text-sm font-bold">{title}</legend>
      <label className="flex h-8 items-center gap-2 rounded-lg border border-input bg-background px-2.5 shadow-xs transition-colors focus-within:border-brand-orange focus-within:ring-2 focus-within:ring-ring/40 hover:border-brand-orange/60">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-4 shrink-0 text-muted-foreground">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter in the search box narrows the list; it doesn't apply the filters.
            if (e.key === "Enter") e.preventDefault();
          }}
          placeholder={searchLabel}
          aria-label={searchLabel}
          className="h-full w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
          data-testid={`${testId}-search`}
        />
      </label>
      <div className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain pe-1 [scrollbar-width:thin]">
        {shown.length === 0 ? <p className="px-2 py-2 text-xs text-muted-foreground">{t("noMatch")}</p> : null}
        {shown.map((o) => {
          const on = chosen.includes(o.id);
          return (
            <label
              key={o.id}
              className={cn(
                "flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors hover:bg-accent active:bg-accent",
                on && "bg-brand-orange/10 font-semibold text-brand-orange-strong",
              )}
            >
              <input type="checkbox" checked={on} onChange={() => onToggle(o.id)} className="size-3.5 shrink-0 accent-[var(--brand-orange-strong)]" />
              <span className="min-w-0 break-words">{o.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function FilterActions({ formId, onClear }: { formId: string; onClear?: () => void }) {
  const t = useTranslations("Shop.filters");
  const { go, filters, pending } = useContext(ShopNav);
  const active = activeFilterCount(filters) > 0;
  return (
    <div className="flex gap-2">
      <button
        type="submit"
        form={formId}
        disabled={pending}
        className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-brand-orange-strong px-3 py-1.5 text-center text-sm leading-tight font-bold text-white shadow-sm transition-all hover:-translate-y-px hover:bg-brand-orange hover:shadow-md hover:shadow-brand-orange/30 active:translate-y-0 active:scale-[0.98] disabled:opacity-70"
        data-testid="filter-apply"
      >
        <FilterIcon />
        {t("apply")}
      </button>
      {active ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            go({ ...filters, min: null, max: null, brands: [], models: [], page: 1 }, { toTop: true });
            onClear?.();
          }}
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-input px-3 py-1.5 text-center text-sm leading-tight font-semibold text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive disabled:opacity-70"
          data-testid="filter-clear"
        >
          {t("clear")}
        </button>
      ) : null}
    </div>
  );
}

/** Sort order as a list of choices, for the sidebar: applied as soon as one is picked. */
function SortChoices() {
  const t = useTranslations("Shop.filters");
  const { go, filters, pending } = useContext(ShopNav);
  const [sort, setSort] = useState(filters.sort);
  const [applied, setApplied] = useState(filters.sort);
  if (applied !== filters.sort) {
    setApplied(filters.sort);
    setSort(filters.sort);
  }
  return (
    <fieldset className="space-y-2" data-testid="shop-sort-sidebar">
      <legend className="mb-2 flex items-center gap-2 text-sm font-extrabold">
        <SortIcon />
        {t("sortTitle")}
      </legend>
      <div className="grid gap-0.5">
        {SHOP_SORTS.map((s) => {
          const on = sort === s;
          return (
            <label
              key={s}
              className={cn(
                "flex min-h-8 cursor-pointer items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-[13px] leading-snug transition-all hover:border-brand-orange/40 hover:bg-accent active:scale-[0.99]",
                on && "border-brand-orange/50 bg-brand-orange/10 font-semibold text-brand-orange-strong",
                pending && "pointer-events-none opacity-70",
              )}
            >
              <input
                type="radio"
                name="shop-sort"
                value={s}
                checked={on}
                onChange={() => {
                  setSort(s);
                  go({ ...filters, sort: s, page: 1 });
                }}
                className="size-3.5 shrink-0 accent-[var(--brand-orange-strong)]"
              />
              {t(`sorts.${s}`)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function SortIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
      <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />
    </svg>
  );
}

/** The filter and sort box beside the results on wide screens (the reading start: the right in Persian). */
export function ShopFilterSidebar(props: FilterPanelProps) {
  const t = useTranslations("Shop.filters");
  const { filters } = useContext(ShopNav);
  const formId = useId();
  // A fresh form whenever the applied filters change (e.g. the back button).
  const key = shopFiltersQuery({ ...filters, sort: "newest", page: 1 });
  return (
    <aside className="hidden lg:block" aria-label={t("title")}>
      <div className="sticky top-24 max-h-[calc(100dvh-7rem)] space-y-4 overflow-y-auto overscroll-contain rounded-xl border bg-card p-4 shadow-xs [scrollbar-width:thin]" data-testid="shop-filter-sidebar">
        <SortChoices />
        <div className="space-y-4 border-t pt-4">
          <h2 className="flex items-center gap-2 text-sm font-extrabold">
            <FilterIcon />
            {t("title")}
          </h2>
          <FilterForm key={key} {...props} formId={formId} />
          <FilterActions formId={formId} />
        </div>
      </div>
    </aside>
  );
}

/** The same filters in a drawer on phones and tablets; it closes once applied. */
export function ShopFilterDrawer(props: FilterPanelProps) {
  const t = useTranslations("Shop.filters");
  const { filters } = useContext(ShopNav);
  const formId = useId();
  const key = shopFiltersQuery({ ...filters, sort: "newest", page: 1 });
  const close = () => openPanel(null);
  return (
    <div className="lg:hidden">
      <SlidePanel name="filters" side="start" label={t("title")} closeLabel={t("close")} title={t("title")} footer={<FilterActions formId={formId} onClear={close} />} testId="shop-filter-drawer">
        <div className="p-4">
          <FilterForm key={key} {...props} formId={formId} onApplied={close} />
        </div>
      </SlidePanel>
    </div>
  );
}

/** How many times "show more" loads by itself as the reader scrolls down; after that it waits for a tap, so the footer can be reached. */
const AUTO_LOADS = 4;
/** A list brought back after the back button is at most this old. */
const KEEP_MS = 30 * 60 * 1000;

// Back/forward inside the site: the list the reader had grown is brought back (see ShopLoadMore).
let poppedAt = 0;
let firstMount = true;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (poppedAt = Date.now()));

type Saved = { last: number; shown: number; y: number; at: number };

function readSaved(key: string): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Saved | null;
    return saved && Number.isInteger(saved.last) && Date.now() - saved.at < KEEP_MS ? saved : null;
  } catch {
    return null;
  }
}

/** Was this page reached with the back or forward button? */
function cameBack(): boolean {
  if (Date.now() - poppedAt < 5000) return true;
  if (!firstMount) return false;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "back_forward";
}

/** The earlier page's link, above the results when the reader arrived on a later page (e.g. from a search engine). */
export function ShopEarlier() {
  const t = useTranslations("Shop.more");
  const { go, filters, pending } = useContext(ShopNav);
  const pathname = usePathname();
  if (filters.page <= 1) return null;
  const q = shopFiltersQuery({ ...filters, page: filters.page - 1 });
  return (
    <div className="mb-4 flex justify-center">
      <a
        href={q ? `${pathname}?${q}` : pathname}
        rel="prev"
        aria-disabled={pending}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          go({ ...filters, page: filters.page - 1 }, { toTop: true });
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border bg-card px-5 text-sm font-semibold transition-colors hover:border-brand-orange/60 hover:text-brand-orange-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        data-testid="shop-earlier"
      >
        <ChevronIcon className="size-4 rotate-180" />
        {t("earlier")}
      </a>
    </div>
  );
}

/**
 * "Show more products" under the grid. The next 24 cards are rendered on the
 * server and added below the ones already shown, without leaving the page.
 * The button loads by itself when it scrolls into view (the first
 * AUTO_LOADS times), with a spinner while it waits; after that, or after a
 * failure, it waits for a tap. It is a real link to the next page (`?page=n`),
 * so it works without JavaScript and search engines can follow it. Filters
 * and sort start a fresh list (the page keys this by the filters). The grown
 * list and the scroll position are kept for the tab's session, so the back
 * button from a product returns the reader to where they were.
 */
export function ShopLoadMore({ pages: firstPages, total, shown: firstShown }: { pages: number; total: number; shown: number }) {
  const t = useTranslations("Shop.more");
  const locale = useLocale();
  const pathname = usePathname();
  const { filters } = useContext(ShopNav);
  const start = Math.min(filters.page, firstPages);
  const query = shopFiltersQuery({ ...filters, page: 1 });
  const storeKey = `shop-more:${locale}:${start}:${query}`;

  const [batches, setBatches] = useState<{ id: number; items: ReactNode }[]>([]);
  const [last, setLast] = useState(start);
  const [pages, setPages] = useState(firstPages);
  const [shown, setShown] = useState(firstShown);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [announce, setAnnounce] = useState("");
  const busy = useRef(false);
  const autoLoads = useRef(0);
  const focusNext = useRef<number | null>(null);
  const restoreY = useRef<number | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const state = useRef({ last, shown });
  useEffect(() => {
    state.current = { last, shown };
  }, [last, shown]);

  const load = useCallback(
    async (to: number, how: "auto" | "tap" | "restore") => {
      const from = state.current.last + 1;
      if (busy.current || to < from) return;
      busy.current = true;
      setLoading(true);
      setFailed(false);
      try {
        const result = await loadMoreProducts({ locale, query, from, to });
        if (!result.ok) throw new Error("not loaded");
        const id = from;
        setBatches((b) => [...b, { id, items: result.items }]);
        setLast(result.last);
        setPages(result.pages);
        setShown((s) => s + result.count);
        state.current = { last: result.last, shown: state.current.shown + result.count };
        setAnnounce(t("added", { count: formatCount(result.count, locale) }));
        if (how === "tap") focusNext.current = id;
      } catch {
        setFailed(true);
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
    [locale, query, t],
  );

  // Back from a product: bring back the batches the reader had, then their place on the page.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const back = cameBack();
    firstMount = false;
    const saved = back ? readSaved(storeKey) : null;
    if (saved && saved.last > start) {
      restoreY.current = saved.y;
      autoLoads.current = AUTO_LOADS; // they had scrolled this far: no surprise loads on the way back
      void load(saved.last, "restore");
    }
  }, [storeKey, start, load]);

  // Remember how far the reader got, for the back button.
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(storeKey, JSON.stringify({ ...state.current, y: window.scrollY, at: Date.now() } satisfies Saved));
      } catch {
        // Private mode or storage full: the list just starts again.
      }
    };
    document.addEventListener("click", save, true);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("click", save, true);
      window.removeEventListener("pagehide", save);
    };
  }, [storeKey]);

  // After new cards are in place: put a tapping reader on the first one, or scroll a returning one back.
  useEffect(() => {
    if (restoreY.current !== null && !loading) {
      const y = restoreY.current;
      restoreY.current = null;
      requestAnimationFrame(() => window.scrollTo({ top: y }));
    }
    if (focusNext.current !== null) {
      const first = document.querySelector<HTMLElement>(`[data-batch="${focusNext.current}"] a`);
      focusNext.current = null;
      first?.focus({ preventScroll: true });
    }
  }, [batches, loading]);

  // Load by itself as the button comes near the bottom of the screen.
  useEffect(() => {
    const el = zone.current;
    if (!el || loading || failed || last >= pages || autoLoads.current >= AUTO_LOADS || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        autoLoads.current += 1;
        void load(state.current.last + 1, "auto");
      },
      { rootMargin: "0px 0px 300px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [last, pages, loading, failed, load]);

  if (pages <= 1 && start <= 1) return null;
  const nextQuery = shopFiltersQuery({ ...filters, page: last + 1 });
  const percent = total > 0 ? Math.min(100, Math.round((shown / total) * 100)) : 100;
  const more = last < pages;
  return (
    <div className="space-y-3 pt-3">
      {batches.map((b) => (
        <ul key={b.id} className={cn(PRODUCT_GRID_CLASS, "shop-batch-in")} data-batch={b.id} data-testid="product-grid-more">
          {b.items}
        </ul>
      ))}
      <div ref={zone} className="flex flex-col items-center gap-3 pt-5 pb-2" data-testid="shop-more">
        <p className="text-sm text-muted-foreground" data-testid="shop-more-count">
          {t("shown", { shown: formatCount(shown, locale), total: formatCount(total, locale) })}
        </p>
        <div aria-hidden className="h-1 w-48 overflow-hidden rounded-full bg-brand-silver">
          <div className="h-full rounded-full bg-brand-orange transition-[inline-size] duration-500 ease-out" style={{ inlineSize: `${percent}%` }} />
        </div>
        {more ? (
          <a
            href={nextQuery ? `${pathname}?${nextQuery}` : pathname}
            rel="next"
            aria-disabled={loading}
            aria-busy={loading}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              void load(last + 1, "tap");
            }}
            className={cn(
              "group/more mt-1 inline-flex min-h-12 min-w-60 items-center justify-center gap-2.5 rounded-full border-2 border-brand-orange-strong bg-card px-6 font-bold text-brand-orange-strong shadow-sm transition-all duration-200",
              "hover:-translate-y-px hover:bg-brand-orange-strong hover:text-white hover:shadow-md hover:shadow-brand-orange/30 active:translate-y-0 active:scale-[0.98]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              loading && "pointer-events-none bg-brand-orange-strong text-white",
            )}
            data-testid="shop-more-button"
          >
            {loading ? (
              <span aria-hidden className="size-5 shrink-0 animate-spin rounded-full border-2 border-current/30 border-t-current" data-testid="shop-more-spinner" />
            ) : (
              <ChevronIcon className="size-5 shrink-0 transition-transform group-hover/more:translate-y-0.5" />
            )}
            <span>{loading ? t("loading") : failed ? t("retry") : t("button")}</span>
          </a>
        ) : (
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-foreground" data-testid="shop-more-done">
            <span aria-hidden className="size-1.5 rounded-full bg-brand-orange" />
            {t("allShown")}
          </p>
        )}
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
      </div>
    </div>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
