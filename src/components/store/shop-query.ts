import "server-only";
import { MoneyError, parseMoneyInput, type DisplayUnit, type Rial } from "@/lib/money";
import type { ShopFilters } from "@/modules/catalog/domain/shop-filters";
import { shopFiltered, type ShopFacets } from "@/modules/catalog/service/storefront";

/** A typed amount in the display unit, in Rial; null when empty or not a valid amount. */
function toRial(amount: string | null, unit: DisplayUnit): Rial | null {
  if (!amount) return null;
  try {
    return parseMoneyInput(amount, unit);
  } catch (e) {
    if (e instanceof MoneyError) return null;
    throw e;
  }
}

/** One page of the shop for the filters from the address bar (shared by the page and "show more"). */
export function shopPage(locale: "fa" | "en", facets: ShopFacets, filters: ShopFilters, unit: DisplayUnit, page = filters.page) {
  return shopFiltered(locale, facets, {
    minPrice: toRial(filters.min, unit),
    maxPrice: toRial(filters.max, unit),
    brands: filters.brands,
    models: filters.models,
    sort: filters.sort,
    page,
  });
}
