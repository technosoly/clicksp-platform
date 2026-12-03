import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ImagePlaceholder } from "@/components/media/catalog-image";
import { ProductGallery, type GalleryItem } from "@/components/store/product-gallery";
import { ProductOptions, type OptionVariant } from "@/components/store/product-options";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { Price } from "@/components/store/price";
import { alternatesFor } from "@/components/store/seo";
import { shopLocale, slugParam } from "@/components/store/shop-locale";
import { formatCount } from "@/lib/i18n/numbers";
import { productPage } from "@/modules/catalog/service/storefront";
import { shopStockCounts } from "@/modules/inventory/service/stock";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await productPage(shopLocale(locale), slugParam(slug));
  if (!product) return {};
  return {
    title: product.title,
    description: product.shortDescription ?? undefined,
    alternates: alternatesFor(shopLocale(locale), "p", product.alternates),
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale: raw, slug } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const product = await productPage(locale, slugParam(slug));
  if (!product) notFound();
  const [t, unit, stock] = await Promise.all([getTranslations("Shop"), getDisplayUnit(), shopStockCounts(product.variants.map((v) => v.id))]);
  const options: OptionVariant[] = product.variants.map((v) => ({
    id: v.id,
    sku: v.sku,
    model: v.model,
    color: v.color,
    colorHex: v.colorHex,
    minOrderQty: v.minOrderQty,
    maxOrderQty: v.maxOrderQty,
    available: stock.get(v.id) ?? 0,
    price: <Price amount={v.price} compareAt={v.compareAtPrice} locale={locale} unit={unit} size="lg" />,
  }));
  const gallery: GalleryItem[] = product.media;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <Breadcrumbs items={[...(product.category ? [{ name: product.category.name, href: `/c/${product.category.slug}` }] : []), { name: product.title }]} />
      <div className="grid gap-6 md:grid-cols-2">
        {gallery.length > 0 ? <ProductGallery items={gallery} title={product.title} /> : <ImagePlaceholder label={product.title} className="aspect-square rounded-lg border" testId="product-photo" />}

        <div className="space-y-4">
          <h1 className="text-2xl font-extrabold leading-snug" data-testid="product-title">
            {product.title}
          </h1>
          {product.shortDescription ? <p className="leading-relaxed">{product.shortDescription}</p> : null}
          {options.length > 0 ? <ProductOptions variants={options} locale={locale} /> : <p className="text-destructive">{t("availability.out")}</p>}
          {product.identifiers.length > 0 || product.warrantyMonths ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {product.identifiers.map((i) => (
                <div key={`${i.type}-${i.value}`} className="contents">
                  <dt className="text-muted-foreground">{t(`identifierTypes.${i.type}`)}</dt>
                  <dd>
                    <bdi dir="ltr">{i.value}</bdi>
                  </dd>
                </div>
              ))}
              {product.warrantyMonths ? (
                <>
                  <dt className="text-muted-foreground">{t("warranty")}</dt>
                  <dd>{t("warrantyMonths", { months: formatCount(product.warrantyMonths, locale) })}</dd>
                </>
              ) : null}
            </dl>
          ) : null}
        </div>
      </div>
    </div>
  );
}
