import { CatalogImage } from "@/components/media/catalog-image";
import { Link } from "@/lib/i18n/navigation";
import type { DisplayUnit } from "@/lib/money";
import type { ProductCard as Card } from "@/modules/catalog/service/storefront";
import { AddToCartForm } from "./add-to-cart-form";
import { Price } from "./price";

export type ProductCardLabels = Record<"in_stock" | "low" | "out" | "chooseOptions", string>;

/**
 * One product in a grid: photo (or placeholder), title, SKU, price,
 * availability, and under them quantity and "add to cart". A product with
 * several versions (colour, model) links to its page to choose one instead;
 * a product out of stock shows a disabled button.
 */
export function ProductCard({ product, locale, unit, availability, labels }: {
  product: Card;
  locale: "fa" | "en";
  unit: DisplayUnit;
  availability: "in_stock" | "low" | "out";
  labels: ProductCardLabels;
}) {
  return (
    <li
      className="group flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-orange/70 hover:shadow-lg hover:shadow-brand-charcoal/10"
      data-testid="product-card"
    >
      <Link href={`/p/${product.slug}`} className="flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <div className="overflow-hidden">
          <CatalogImage
            renditions={product.image.renditions}
            alt={product.image.alt}
            sizes="(min-width: 1024px) 240px, (min-width: 640px) 33vw, 50vw"
            width={320}
            className="aspect-square transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3 pb-2">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-brand-orange-strong" data-testid="product-card-title">
            {product.title}
          </h3>
          <span dir="ltr" className="text-start text-xs text-muted-foreground">
            {product.sku}
          </span>
          <div className="mt-auto pt-2">
            <Price amount={product.price} compareAt={product.compareAtPrice} locale={locale} unit={unit} />
            <span className={availability === "out" ? "text-xs text-destructive" : availability === "low" ? "text-xs text-brand-orange-strong" : "text-xs text-success"} data-testid="product-card-availability">
              {labels[availability]}
            </span>
          </div>
        </div>
      </Link>
      <div className="px-3 pb-3">
        {availability === "out" ? (
          <span aria-disabled="true" className="flex h-10 w-full cursor-not-allowed items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground" data-testid="card-out-of-stock">
            {labels.out}
          </span>
        ) : product.hasOptions ? (
          <Link
            href={`/p/${product.slug}`}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border-2 border-brand-orange-strong text-sm font-bold text-brand-orange-strong transition-all duration-200 hover:bg-brand-orange-strong hover:text-white hover:shadow-md hover:shadow-brand-orange/30 active:scale-[0.98]"
            data-testid="card-choose-options"
          >
            {labels.chooseOptions}
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" className="size-4 rtl:-scale-x-100">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
        ) : (
          <AddToCartForm variantId={product.variantId} minQty={product.minOrderQty} maxQty={product.maxOrderQty} locale={locale} variant="card" stacked />
        )}
      </div>
    </li>
  );
}
