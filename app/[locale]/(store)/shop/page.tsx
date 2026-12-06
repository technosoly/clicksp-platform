import { BuilderPage } from "@/components/builder/builder-page";
import { PageLook } from "@/components/look/page-look";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { ProductGrid } from "@/components/store/product-grid";
import { ShopBrowser, ShopFilterButton, ShopFilterDrawer, ShopFilterSidebar, ShopPager, ShopResults, ShopSortSelect, type FilterPanelProps } from "@/components/store/shop-browser";
import { shopLocale } from "@/components/store/shop-locale";
import { formatCount } from "@/lib/i18n/numbers";
import { CURRENCY_LABELS, formatMoney, MoneyError, parseMoneyInput, type DisplayUnit, type Rial } from "@/lib/money";
import { activeFilterCount, parseShopFilters } from "@/modules/catalog/domain/shop-filters";
import { shopFacets, shopFiltered } from "@/modules/catalog/service/storefront";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations("Header");
  // Filtered and sorted views are the same products: search engines index the plain shop only.
  const filtered = Object.keys(await searchParams).some((k) => k !== "page");
  return {
    title: t("shopTitle"),
    alternates: { canonical: `/${locale}/shop`, languages: { fa: "/fa/shop", en: "/en/shop", "x-default": "/fa/shop" } },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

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

/**
 * The shop page: every published product, newest first, with filters (price
 * range, brand, model from the sub-categories) and a sort order, all applied
 * on the server. On wide screens sort and filters sit together in the
 * sidebar at the reading start; phones get a drawer. New results load in
 * place (see ShopBrowser).
 */
export default async function ShopPage({ params, searchParams }: Props) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const filters = parseShopFilters(await searchParams);
  const [t, tShop, tFilters, unit, facets] = await Promise.all([getTranslations("Header"), getTranslations("Shop"), getTranslations("Shop.filters"), getDisplayUnit(), shopFacets(locale)]);
  const result = await shopFiltered(locale, facets, {
    minPrice: toRial(filters.min, unit),
    maxPrice: toRial(filters.max, unit),
    brands: filters.brands,
    models: filters.models,
    sort: filters.sort,
    page: filters.page,
  });
  const page = Math.min(filters.page, result.pages);
  const panel: FilterPanelProps = {
    brands: facets.brands,
    models: facets.models,
    range: facets.priceRange
      ? { min: formatMoney(facets.priceRange.min, { locale, unit, label: false }), max: formatMoney(facets.priceRange.max, { locale, unit, label: false }) }
      : null,
    unitLabel: CURRENCY_LABELS[locale][unit],
  };
  const filtered = activeFilterCount(filters) > 0;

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
              <div className="space-y-6">
                <ProductGrid products={result.products} locale={locale} unit={unit} empty={filtered ? tFilters("empty") : t("shopEmpty")} />
                <ShopPager
                  pages={result.pages}
                  labels={{
                    pagination: tShop("pagination"),
                    previous: tShop("previous"),
                    next: tShop("next"),
                    pageOf: tShop("pageOf", { page: formatCount(page, locale), pages: formatCount(result.pages, locale) }),
                  }}
                />
              </div>
            </ShopResults>
          </div>
        </div>
        <ShopFilterDrawer {...panel} />
      </div>
    </ShopBrowser>
  );
  return <BuilderPage page="shop" locale={locale} natives={{ "shop.main": main }} />;
}
