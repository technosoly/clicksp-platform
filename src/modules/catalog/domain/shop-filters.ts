/**
 * The shop page's filters and sort order as they travel in the address bar,
 * read and written in one place. Pure (no I/O), so the filter panel in the
 * browser builds exactly the addresses the server reads.
 *
 *   /shop?sort=price_asc&min=100000&max=500000&brand=<id>,<id>&model=<id>&page=2
 *
 * `min` and `max` are whole amounts in the store's display unit (what the
 * shopper typed); the server turns them into Rial through `src/lib/money`.
 * Anything malformed is dropped, never an error: a bad link shows the
 * unfiltered shop.
 */
import { toEnDigits } from "@/lib/persian-text";

export const SHOP_SORTS = ["newest", "price_asc", "price_desc"] as const;
export type ShopSort = (typeof SHOP_SORTS)[number];

/** At most this many brands (or models) at once. */
export const MAX_FILTER_IDS = 20;
/** Longest price a shopper may type (digits): far above any real part. */
const MAX_PRICE_DIGITS = 13;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ShopFilters {
  sort: ShopSort;
  /** Whole amounts in the display unit, as ASCII digits; null when not set. */
  min: string | null;
  max: string | null;
  /** Sub-category ids (admin: ریز دسته‌بندی‌ها) of kind brand and model. */
  brands: string[];
  models: string[];
  page: number;
}

export const NO_FILTERS: ShopFilters = { sort: "newest", min: null, max: null, brands: [], models: [], page: 1 };

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** A whole, non-negative amount from what was typed: Persian or ASCII digits, separators ignored. */
export function cleanAmount(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = toEnDigits(input).replace(/[,٬\s‌_]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const trimmed = digits.replace(/^0+(?=\d)/, "");
  return trimmed.length > MAX_PRICE_DIGITS ? null : trimmed;
}

function ids(value: string | string[] | undefined): string[] {
  const raw = (Array.isArray(value) ? value.join(",") : (value ?? "")).slice(0, 2000);
  return [...new Set(raw.split(",").map((s) => s.trim().toLowerCase()).filter((s) => UUID.test(s)))].slice(0, MAX_FILTER_IDS);
}

function page(value: string | undefined): number {
  const n = value ? Number(toEnDigits(value)) : 1;
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
}

/** The filters in a request's search params. */
export function parseShopFilters(params: Params): ShopFilters {
  const sort = first(params.sort);
  let min = cleanAmount(first(params.min));
  let max = cleanAmount(first(params.max));
  // "From 500 to 100" means 100..500.
  if (min !== null && max !== null && BigInt(min) > BigInt(max)) [min, max] = [max, min];
  return {
    sort: SHOP_SORTS.includes(sort as ShopSort) ? (sort as ShopSort) : "newest",
    min: min === "0" ? null : min,
    max,
    brands: ids(params.brand),
    models: ids(params.model),
    page: page(first(params.page)),
  };
}

/** The search params for these filters (defaults left out), without the leading "?". */
export function shopFiltersQuery(filters: ShopFilters): string {
  const q = new URLSearchParams();
  if (filters.sort !== "newest") q.set("sort", filters.sort);
  if (filters.min) q.set("min", filters.min);
  if (filters.max) q.set("max", filters.max);
  if (filters.brands.length) q.set("brand", filters.brands.join(","));
  if (filters.models.length) q.set("model", filters.models.join(","));
  if (filters.page > 1) q.set("page", String(filters.page));
  return q.toString();
}

/** How many filters are switched on (sort and page don't count). */
export function activeFilterCount(filters: ShopFilters): number {
  return (filters.min ? 1 : 0) + (filters.max ? 1 : 0) + filters.brands.length + filters.models.length;
}
