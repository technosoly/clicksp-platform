import { BuilderPage } from "@/components/builder/builder-page";
import { PageLook } from "@/components/look/page-look";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { ProductGrid } from "@/components/store/product-grid";
import { ShopBrowser, ShopEarlier, ShopFilterButton, ShopFilterDrawer, ShopFilterSidebar, ShopLoadMore, ShopResults, ShopSortSelect, type FilterPanelProps } from "@/components/store/shop-browser";
import { shopLocale } from "@/components/store/shop-locale";
import { formatCount } from "@/lib/i18n/numbers";
import { CURRENCY_LABELS, formatMoney } from "@/lib/money";
import { activeFilterCount, parseShopFilters, shopFiltersQuery } from "@/modules/catalog/domain/shop-filters";
import { PAGE_SIZE, shopFacets } from "@/modules/catalog/service/storefront";
import { shopPage } from "@/components/store/shop-query";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations("Header");
  const sp = await searchParams;
  // Filtered and sorted views are the same products: search engines index the plain shop only.
  const filtered = Object.keys(sp).some((k) => k !== "page");
  // Each later page lists other products, so it is its own canonical page (Google's advice for "load more").
  const page = parseShopFilters(sp).page;
  const at = (l: string) => (page > 1 ? `/${l}/shop?page=${page}` : `/${l}/shop`);
  return {
    title: page > 1 ? t("shopTitlePage", { page: formatCount(page, locale) }) : t("shopTitle"),
    alternates: { canonical: at(locale), languages: { fa: at("fa"), en: at("en"), "x-default": at("fa") } },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * The shop page: every published product, newest first, with filters (price
 * range, brand, model from the sub-categories) and a sort order, all applied
 * on the server. On wide screens sort and filters sit together in the
 * sidebar at the reading start; phones get a drawer. New results load in
 * place (see ShopBrowser), and "show more" adds the next 24 under them
 * (see ShopLoadMore).
 */
export default async function ShopPage({ params, searchParams }: Props) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const filters = parseShopFilters(await searchParams);
  const [t, tFilters, unit, facets] = await Promise.all([getTranslations("Header"), getTranslations("Shop.filters"), getDisplayUnit(), shopFacets(locale)]);
  const result = await shopPage(locale, facets, filters, unit);
  const panel: FilterPanelProps = {
    brands: facets.brands,
    models: facets.models,
    range: facets.priceRange
      ? { min: formatMoney(facets.priceRange.min, { locale, unit, label: false }), max: formatMoney(facets.priceRange.max, { locale, unit, label: false }) }
      : null,
    unitLabel: CURRENCY_LABELS[locale][unit],
  };
  const filtered = activeFilterCount(filters) > 0;
  // Arriving on a later page (from a search engine or a shared link): the count includes the pages before it.
  const shownBefore = (Math.min(filters.page, result.pages) - 1) * PAGE_SIZE;

  const main = (
    <ShopBrowser filters={filters}>
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6" data-look="shop.page">
        <PageLook page="shop" />
        <Breadcrumbs items={[{ name: t("shopTitle") }]} />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-extrabold" data-testid="shop-heading">
            {t("shopTitle")}
          </h1>
          {result.total > 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="shop-count">
              {t("shopCount", { count: formatCount(result.total, locale) })}
            </p>
          ) : null}
        </div>
        <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <ShopFilterSidebar {...panel} />
          <div className="min-w-0 space-y-4">
            <div className="flex items-center justify-between gap-2 lg:hidden">
              <ShopFilterButton />
              <ShopSortSelect />
            </div>
            <ShopResults>
              <ShopEarlier />
              <ProductGrid products={result.products} locale={locale} unit={unit} empty={filtered ? tFilters("empty") : t("shopEmpty")} />
              {/* A fresh list whenever the filters or sort change. */}
              <ShopLoadMore key={shopFiltersQuery(filters)} pages={result.pages} total={result.total} shown={shownBefore + result.products.length} />
            </ShopResults>
          </div>
        </div>
        <ShopFilterDrawer {...panel} />
      </div>
    </ShopBrowser>
  );
  return <BuilderPage page="shop" locale={locale} natives={{ "shop.main": main }} />;
}
