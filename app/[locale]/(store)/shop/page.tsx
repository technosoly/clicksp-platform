import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { Pagination } from "@/components/store/pagination";
import { ProductGrid } from "@/components/store/product-grid";
import { shopLocale } from "@/components/store/shop-locale";
import { formatCount } from "@/lib/i18n/numbers";
import { pageNumber, shopAll } from "@/modules/catalog/service/storefront";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations("Header");
  return { title: t("shopTitle"), alternates: { canonical: `/${locale}/shop`, languages: { fa: "/fa/shop", en: "/en/shop", "x-default": "/fa/shop" } } };
}

/** The shop page: every published product, newest first. */
export default async function ShopPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const page = pageNumber((await searchParams).page);
  const [t, result, unit] = await Promise.all([getTranslations("Header"), shopAll(locale, page), getDisplayUnit()]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <Breadcrumbs items={[{ name: t("shopTitle") }]} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-extrabold" data-testid="shop-heading">
          {t("shopTitle")}
        </h1>
        {result.total > 0 ? <p className="text-sm text-muted-foreground">{t("shopCount", { count: formatCount(result.total, locale) })}</p> : null}
      </div>
      <ProductGrid products={result.products} locale={locale} unit={unit} empty={t("shopEmpty")} />
      <Pagination path="/shop" params={{}} page={page} pages={result.pages} locale={locale} />
    </div>
  );
}
