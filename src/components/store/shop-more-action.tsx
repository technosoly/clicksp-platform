"use server";

import type { ReactNode } from "react";
import { z } from "zod";
import { ProductGridItems } from "./product-grid";
import { shopLocale } from "./shop-locale";
import { parseShopFilters } from "@/modules/catalog/domain/shop-filters";
import { shopFacets } from "@/modules/catalog/service/storefront";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { shopPage } from "./shop-query";

/** At most this many pages in one call (bringing a long list back after the back button). */
const MAX_PAGES_PER_CALL = 10;

const input = z.object({
  locale: z.string().max(5),
  query: z.string().max(4000),
  from: z.number().int().min(2).max(1000),
  to: z.number().int().min(2).max(1000),
});

export type MoreProducts = { ok: true; items: ReactNode; count: number; last: number; pages: number } | { ok: false };

/**
 * The shop's "show more": the product cards of pages `from`..`to` for the
 * filters and sort in `query` (the shop's search params), rendered on the
 * server like the first page. Public data only, the same as the shop page.
 */
export async function loadMoreProducts(raw: { locale: string; query: string; from: number; to: number }): Promise<MoreProducts> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { query, from } = parsed.data;
  const to = Math.min(parsed.data.to, from + MAX_PAGES_PER_CALL - 1);
  if (to < from) return { ok: false };
  const locale = shopLocale(parsed.data.locale);
  const filters = parseShopFilters(Object.fromEntries(new URLSearchParams(query)));
  const [facets, unit] = await Promise.all([shopFacets(locale), getDisplayUnit()]);
  const pages = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const results = await Promise.all(pages.map((p) => shopPage(locale, facets, filters, unit, p)));
  const total = results[0]?.pages ?? 1;
  const products = results.filter((_, i) => pages[i]! <= total).flatMap((r) => r.products);
  return { ok: true, items: <ProductGridItems products={products} locale={locale} unit={unit} />, count: products.length, last: Math.min(to, total), pages: total };
}
