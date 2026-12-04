"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CatalogImage } from "@/components/media/catalog-image";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import type { Rendition } from "@/modules/media/domain/image-rules";
import { AddToCartForm } from "./add-to-cart-form";

export type ProductCardLabels = Record<"in_stock" | "low" | "out" | "color" | "model" | "moreOptions", string>;

type Availability = "in_stock" | "low" | "out";
type Photo = { renditions: Rendition[]; alt: string };

/** One version as the card needs it; prices come formatted from the server. */
export interface CardOption {
  variantId: string;
  color: string | null;
  colorHex: string | null;
  model: string | null;
  price: ReactNode;
  minOrderQty: number;
  maxOrderQty: number | null;
  availability: Availability;
  image: Photo | null;
}

export interface CardView {
  id: string;
  title: string;
  slug: string;
  image: Photo;
  /** The main version, shown first. */
  main: CardOption;
  /** Every version the card can switch to (the main one first); [] for a single-version product. */
  options: CardOption[];
  /** More versions are on sale than the card lists; the rest are on the product page. */
  moreOnPage: boolean;
}

/** How many colour swatches fit on a phone card before "+n". */
const SWATCHES = 5;

/**
 * One product in a grid: photo, title, price, availability, and under them
 * quantity and "add to cart". A product with several versions shows its
 * colours (swatches) and models (chips) on the card: picking one switches
 * the price, the availability, the version added to the cart and, when that
 * version has a photo, the card's photo. The server re-checks price, limits
 * and stock when it is added.
 */
export function ProductCard({ product, locale, labels }: { product: CardView; locale: "fa" | "en"; labels: ProductCardLabels }) {
  const { options } = product;
  const [chosenId, setChosenId] = useState(product.main.variantId);
  const [picked, setPicked] = useState(false);

  const colors = useMemo(() => {
    const seen = new Map<string, { name: string; hex: string | null; out: boolean }>();
    for (const o of options) {
      if (!o.color) continue;
      const c = seen.get(o.color) ?? { name: o.color, hex: o.colorHex, out: true };
      c.hex ??= o.colorHex;
      c.out &&= o.availability === "out";
      seen.set(o.color, c);
    }
    return [...seen.values()];
  }, [options]);

  const chosen = options.find((o) => o.variantId === chosenId) ?? product.main;
  const inColor = colors.length > 0 ? options.filter((o) => o.color === chosen.color) : options;
  const models = inColor.filter((o) => o.model);

  const choose = (o: CardOption) => {
    setChosenId(o.variantId);
    setPicked(true);
  };
  const pickColor = (name: string) => {
    const same = options.filter((o) => o.color === name);
    const next = same.find((o) => o.model === chosen.model) ?? same.find((o) => o.availability !== "out") ?? same[0];
    if (next) choose(next);
  };

  // The product's main photo until a version with its own photo is picked.
  const photo = (picked && chosen.image) || product.image;
  const href = `/p/${product.slug}`;
  const shownColors = colors.slice(0, SWATCHES);
  const hiddenColors = colors.length - shownColors.length;

  return (
    <li
      className="group flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-orange/70 hover:shadow-lg hover:shadow-brand-charcoal/10"
      data-testid="product-card"
    >
      <Link href={href} className="flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <div className="overflow-hidden">
          <CatalogImage
            key={photo.renditions[0]?.key ?? "none"}
            renditions={photo.renditions}
            alt={photo.alt}
            sizes="(min-width: 1024px) 240px, (min-width: 640px) 33vw, 50vw"
            width={320}
            className="aspect-square transition-transform duration-300 group-hover:scale-[1.04]"
            testId="product-card-image"
          />
        </div>
        <h3
          className="line-clamp-2 px-2.5 pt-2.5 text-[13px] leading-snug font-semibold transition-colors group-hover:text-brand-orange-strong sm:px-3 sm:pt-3 sm:text-sm"
          data-testid="product-card-title"
        >
          {product.title}
        </h3>
      </Link>

      <div className="flex flex-1 flex-col gap-2 px-2.5 pt-2 sm:px-3">
        {shownColors.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={labels.color} data-testid="card-colors">
            {shownColors.map((c) => {
              const on = c.name === chosen.color;
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => pickColor(c.name)}
                  aria-pressed={on}
                  aria-label={`${labels.color}: ${c.name}`}
                  title={c.name}
                  className={cn(
                    "inline-flex items-center justify-center rounded-full border-2 transition-all duration-200 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    c.hex ? "size-7 p-0.5" : "min-h-7 max-w-full px-2 py-0.5 text-[11px] leading-tight",
                    on ? "border-brand-orange-strong shadow-sm shadow-brand-orange/30" : "border-transparent hover:border-brand-orange/60",
                    c.out && "opacity-50",
                  )}
                  data-testid="card-color"
                >
                  {c.hex ? <span aria-hidden className="block size-full rounded-full border shadow-inner" style={{ backgroundColor: c.hex }} /> : <span className="break-words">{c.name}</span>}
                </button>
              );
            })}
            {hiddenColors > 0 ? (
              <Link href={href} className="text-xs font-semibold text-muted-foreground hover:text-brand-orange-strong" aria-label={labels.moreOptions}>
                +{formatCount(hiddenColors, locale)}
              </Link>
            ) : null}
          </div>
        ) : null}

        {models.length > 1 || (models.length === 1 && colors.length === 0) ? (
          <div
            className="-mx-2.5 flex gap-1.5 overflow-x-auto px-2.5 pb-0.5 [scrollbar-width:none] sm:-mx-3 sm:px-3"
            role="group"
            aria-label={labels.model}
            data-testid="card-models"
          >
            {models.map((o) => {
              const on = o.variantId === chosen.variantId;
              return (
                <button
                  key={o.variantId}
                  type="button"
                  onClick={() => choose(o)}
                  aria-pressed={on}
                  className={cn(
                    "h-7 shrink-0 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs",
                    on ? "border-brand-orange-strong bg-brand-orange/10 text-brand-orange-strong" : "border-border bg-background hover:border-brand-orange/60",
                    o.availability === "out" && "opacity-55",
                  )}
                  data-testid="card-model"
                >
                  {o.model}
                </button>
              );
            })}
          </div>
        ) : null}
        {colors.length > 0 && models.length === 1 ? <p className="text-[11px] leading-snug break-words text-muted-foreground">{models[0]!.model}</p> : null}

        <div className="mt-auto pt-1">
          <div data-testid="product-card-price">{chosen.price}</div>
          <span
            className={cn("text-xs", chosen.availability === "out" ? "text-destructive" : chosen.availability === "low" ? "text-brand-orange-strong" : "text-success")}
            data-testid="product-card-availability"
          >
            {labels[chosen.availability]}
          </span>
        </div>
      </div>

      <div className="px-2.5 pt-2 pb-2.5 sm:px-3 sm:pb-3">
        {chosen.availability === "out" ? (
          <span
            aria-disabled="true"
            className="flex h-9 w-full cursor-not-allowed items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground sm:h-10 sm:text-sm"
            data-testid="card-out-of-stock"
          >
            {labels.out}
          </span>
        ) : (
          <AddToCartForm key={chosen.variantId} variantId={chosen.variantId} minQty={chosen.minOrderQty} maxQty={chosen.maxOrderQty} locale={locale} variant="card" />
        )}
        {product.moreOnPage ? (
          <Link href={href} className="mt-1.5 block text-center text-[11px] text-muted-foreground hover:text-brand-orange-strong">
            {labels.moreOptions}
          </Link>
        ) : null}
      </div>
    </li>
  );
}
