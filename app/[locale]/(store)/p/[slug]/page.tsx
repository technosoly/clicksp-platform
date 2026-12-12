import { BuilderPage } from "@/components/builder/builder-page";
import { RichText } from "@/components/rich-text";
import { descriptionToPlainText } from "@/lib/rich-text";
import { PageLook } from "@/components/look/page-look";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ImagePlaceholder } from "@/components/media/catalog-image";
import type { GalleryItem } from "@/components/store/product-gallery";
import type { OptionVariant } from "@/components/store/product-options";
import { ProductShowcase } from "@/components/store/product-showcase";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { Price } from "@/components/store/price";
import { ProductReviews, RatingSummary } from "@/components/store/product-reviews";
import { alternatesFor } from "@/components/store/seo";
import { shopLocale, slugParam } from "@/components/store/shop-locale";
import { formatCount } from "@/lib/i18n/numbers";
import { variantImageIds } from "@/modules/catalog/domain/variant-images";
import { productPage } from "@/modules/catalog/service/storefront";
import { shopStockCounts } from "@/modules/inventory/service/stock";
import { currentCustomer } from "@/modules/identity/service/current-customer";
import { productReviews, reviewFormFor } from "@/modules/reviews/service/reviews";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await productPage(shopLocale(locale), slugParam(slug));
  if (!product) return {};
  return {
    title: product.title,
    description: descriptionToPlainText(product.shortDescription, { oneLine: true }).slice(0, 300) || undefined,
    alternates: alternatesFor(shopLocale(locale), "p", product.alternates),
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale: raw, slug } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const product = await productPage(locale, slugParam(slug));
  if (!product) notFound();
  const [t, unit, stock, reviews, reviewForm] = await Promise.all([
    getTranslations("Shop"),
    getDisplayUnit(),
    shopStockCounts(product.variants.map((v) => v.id)),
    productReviews(product.id),
    currentCustomer().then((customer) => reviewFormFor(customer, product.id)),
  ]);
  // Structured data with the approved rating, only once the product has approved reviews.
  const main0 = product.variants[0];
  const plainDescription = descriptionToPlainText(product.shortDescription, { oneLine: true });
  const jsonLd =
    reviews.count > 0
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.title,
          ...(plainDescription ? { description: plainDescription } : {}),
          ...(main0 ? { sku: main0.sku, offers: { "@type": "Offer", price: main0.price.toString(), priceCurrency: "IRR", availability: (stock.get(main0.id) ?? 0) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" } } : {}),
          aggregateRating: { "@type": "AggregateRating", ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 },
        }
      : null;
  const imageOf = variantImageIds(product.variants, product.media);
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
    imageId: imageOf.get(v.id) ?? null,
  }));
  const gallery: GalleryItem[] = product.media;

  const main = (
    // Phones and tablets: room at the bottom for the fixed price and "add to cart" bar.
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6 pb-40 lg:pb-10" data-look="product.page">
      <PageLook page="product" />
      <Breadcrumbs items={[...(product.category ? [{ name: product.category.name, href: `/c/${product.category.slug}` }] : []), { name: product.title }]} />
      <ProductShowcase
        gallery={gallery}
        placeholder={<ImagePlaceholder label={product.title} className="aspect-square rounded-xl border" testId="product-photo" />}
        title={product.title}
        locale={locale}
        heading={
          <div className="space-y-1.5">
            <h1 className="text-2xl leading-snug font-extrabold" data-testid="product-title">
              {product.title}
            </h1>
            <RatingSummary view={reviews} locale={locale} />
          </div>
        }
        description={product.shortDescription ? <RichText text={product.shortDescription} /> : null}
        variants={options}
        outOfStock={<p className="text-destructive">{t("availability.out")}</p>}
        details={
          product.identifiers.length > 0 || product.warrantyMonths ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border bg-card p-4 text-sm" data-look="product.details">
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
          ) : null
        }
      />
      <ProductReviews productId={product.id} productSlug={product.slug} view={reviews} form={reviewForm} locale={locale} />
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} /> : null}
    </div>
  );
  return <BuilderPage page="product" locale={locale} natives={{ "product.main": main }} productSlug={product.slug} />;
}
