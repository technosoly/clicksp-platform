import { getTranslations } from "next-intl/server";
import type { DisplayUnit } from "@/lib/money";
import type { CardVariant, ProductCard as Card } from "@/modules/catalog/service/storefront";
import { shopAvailability } from "@/modules/inventory/service/stock";
import { Price } from "./price";
import { ProductCard, type CardOption, type CardView } from "./product-card";

/** A grid of product cards with their availability (one query for the whole page). */
export async function ProductGrid({ products, locale, unit, empty }: { products: Card[]; locale: "fa" | "en"; unit: DisplayUnit; empty: string }) {
  const t = await getTranslations("Shop");
  if (products.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground" data-testid="product-grid-empty">
        {empty}
      </p>
    );
  }
  const availability = await shopAvailability([...new Set(products.flatMap((p) => [p.variantId, ...p.variants.map((v) => v.variantId)]))]);
  const labels = {
    in_stock: t("availability.in_stock"),
    low: t("availability.low"),
    out: t("availability.out"),
    color: t("color"),
    model: t("model"),
    moreOptions: t("moreOptions"),
  };
  const option = (v: Pick<CardVariant, "variantId" | "color" | "colorHex" | "model" | "price" | "compareAtPrice" | "minOrderQty" | "maxOrderQty" | "image">): CardOption => ({
    variantId: v.variantId,
    color: v.color,
    colorHex: v.colorHex,
    model: v.model,
    price: <Price amount={v.price} compareAt={v.compareAtPrice} locale={locale} unit={unit} />,
    minOrderQty: v.minOrderQty,
    maxOrderQty: v.maxOrderQty,
    availability: availability.get(v.variantId) ?? "out",
    image: v.image,
  });
  const views: CardView[] = products.map((p) => {
    const options = p.variants.map(option);
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      image: p.image,
      main:
        options.find((o) => o.variantId === p.variantId) ??
        option({ variantId: p.variantId, color: null, colorHex: null, model: null, price: p.price, compareAtPrice: p.compareAtPrice, minOrderQty: p.minOrderQty, maxOrderQty: p.maxOrderQty, image: null }),
      options,
      // Versions beyond what the card lists, or ones it can't tell apart by name.
      moreOnPage: p.hasOptions && (options.length === 0 || p.variantCount > options.length),
    };
  });
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="product-grid">
      {views.map((p) => (
        <ProductCard key={p.id} product={p} locale={locale} labels={labels} />
      ))}
    </ul>
  );
}
