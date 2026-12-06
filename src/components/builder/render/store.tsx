import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { CatalogImage, ImagePlaceholder } from "@/components/media/catalog-image";
import { AddToCartForm } from "@/components/store/add-to-cart-form";
import { MainCategoryBox } from "@/components/store/main-category-box";
import { Price } from "@/components/store/price";
import { ProductGallery } from "@/components/store/product-gallery";
import { ProductGrid } from "@/components/store/product-grid";
import { Link } from "@/lib/i18n/navigation";
import type { Node } from "@/modules/pagebuilder/domain/document";
import { categoryPage, productCardsBySlugs, productPage, shopHome } from "@/modules/catalog/service/storefront";
import { shopStockCounts } from "@/modules/inventory/service/stock";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

/**
 * The page builder's store elements (Server Components): product grids,
 * one product's photo, title, price, gallery and "add to cart", categories
 * and related products, read from the catalog like the store's own pages.
 * Without a chosen product they show the product of the product page.
 */

const product = cache((locale: "fa" | "en", slug: string) => productPage(locale, slug));

async function Empty({ text }: { text: "noProduct" | "empty" }) {
  const t = await getTranslations("Builder.ui");
  return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t(text)}</p>;
}

export async function StoreElement({ node, locale, productSlug }: { node: Node; locale: "fa" | "en"; productSlug: string | null }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- props were checked against the element schema
  const p = node.props as Record<string, any>;
  const slug = (p.product as string | undefined) || productSlug;
  switch (node.type) {
    case "productGrid": {
      const [unit, ts] = await Promise.all([getDisplayUnit(), getTranslations("Shop")]);
      const count = p.count as number;
      let products;
      if (p.source === "category") products = p.category ? ((await categoryPage(locale, p.category, 1))?.products ?? []) : [];
      else if (p.source === "picked") products = await productCardsBySlugs(locale, p.products as string[]);
      else products = (await shopHome(locale, { categories: 0, latest: count })).latest;
      return <ProductGrid products={products.slice(0, count)} locale={locale} unit={unit} empty={ts("productsEmpty")} />;
    }
    case "productCategories": {
      const [home, th] = await Promise.all([shopHome(locale, { categories: p.count as number, latest: 0 }), getTranslations("Header")]);
      if (home.categories.length === 0) return <Empty text="empty" />;
      if (p.layout === "list")
        return (
          <ul className="flex flex-col gap-2">
            {home.categories.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="hover:text-brand-orange-strong">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        );
      return (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {home.categories.map((c) => (
            <MainCategoryBox key={c.id} name={c.name} href={`/c/${c.slug}`} renditions={c.renditions} cta={th("viewProducts")} />
          ))}
        </ul>
      );
    }
  }
  if (!slug) return <Empty text="noProduct" />;
  const item = await product(locale, slug);
  if (!item) return <Empty text="noProduct" />;
  switch (node.type) {
    case "productImage": {
      const img = item.images[0];
      return img ? <CatalogImage renditions={img.renditions} alt={img.alt} sizes="(min-width: 768px) 50vw, 100vw" className="pb-in" /> : <ImagePlaceholder label={item.title} className="pb-in aspect-square rounded-xl border" />;
    }
    case "productTitle": {
      const Tag = (p.tag as "h1") || "h1";
      return <Tag className="pb-in">{item.title}</Tag>;
    }
    case "productPrice": {
      const v = item.variants[0];
      if (!v) return null;
      const unit = await getDisplayUnit();
      return <Price amount={v.price} compareAt={v.compareAtPrice} locale={locale} unit={unit} size="lg" />;
    }
    case "addToCart": {
      const stock = await shopStockCounts(item.variants.map((v) => v.id));
      const v = item.variants.find((x) => (stock.get(x.id) ?? 0) > 0);
      if (!v) {
        const t = await getTranslations("Shop");
        return <p className="text-destructive">{t("availability.out")}</p>;
      }
      return <AddToCartForm variantId={v.id} minQty={v.minOrderQty} maxQty={v.maxOrderQty} locale={locale} />;
    }
    case "productGallery":
      return item.media.length ? <ProductGallery items={item.media} title={item.title} /> : <ImagePlaceholder label={item.title} className="aspect-square rounded-xl border" />;
    case "relatedProducts": {
      const [unit, ts] = await Promise.all([getDisplayUnit(), getTranslations("Shop")]);
      const list = item.category ? ((await categoryPage(locale, item.category.slug, 1))?.products ?? []) : [];
      return <ProductGrid products={list.filter((c) => c.id !== item.id).slice(0, p.count as number)} locale={locale} unit={unit} empty={ts("productsEmpty")} />;
    }
    default:
      return null;
  }
}
