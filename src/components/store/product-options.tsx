"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { AddToCartForm } from "@/components/store/add-to-cart-form";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";

export interface OptionVariant {
  id: string;
  sku: string;
  model: string | null;
  color: string | null;
  colorHex: string | null;
  minOrderQty: number;
  maxOrderQty: number | null;
  /** Units a shopper may buy now. */
  available: number;
  /** The price, already formatted on the server. */
  price: ReactNode;
  /** The gallery photo of this version (its own, or one of the same colour). */
  imageId: string | null;
}

/** At or below this many, the page says how many are left. */
const FEW = 5;

/** The version shown first: the first one in stock, else the first. */
export function firstVariant<T extends { available: number }>(variants: readonly T[]): T | undefined {
  return variants.find((v) => v.available > 0) ?? variants[0];
}

const choice = (on: boolean, out: boolean) =>
  cn(
    "transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    on ? "border-brand-orange-strong bg-brand-orange/10 shadow-sm shadow-brand-orange/20" : "border-border bg-background hover:-translate-y-px hover:border-brand-orange/60 hover:shadow-sm",
    out && "opacity-60",
  );

/**
 * The product's information box: description first (it scrolls inside the
 * box when long), then colour and model, then the price right above the
 * quantity and "add to cart" (both one height). On phones and tablets the
 * price and the buttons stay fixed at the bottom of the screen, just above
 * the bottom menu bar.
 *
 * Colour comes first: picking it narrows the models to those made in that
 * colour, and the price, stock, SKU and gallery photo follow the chosen
 * version (`onVariantChange`). The server re-checks price, limits and stock
 * when it is added to the cart.
 */
export function ProductOptions({
  variants,
  locale,
  description,
  onVariantChange,
}: {
  variants: OptionVariant[];
  locale: "fa" | "en";
  description?: ReactNode;
  onVariantChange?: (variant: OptionVariant) => void;
}) {
  const t = useTranslations("Shop");
  const colors = useMemo(() => {
    const seen = new Map<string, { name: string; hex: string | null; available: number }>();
    for (const v of variants) {
      if (!v.color) continue;
      const c = seen.get(v.color) ?? { name: v.color, hex: v.colorHex, available: 0 };
      c.available += v.available;
      c.hex ??= v.colorHex;
      seen.set(v.color, c);
    }
    return [...seen.values()];
  }, [variants]);
  const first = firstVariant(variants)!;
  const [color, setColor] = useState<string | null>(first.color);
  const [model, setModel] = useState<string | null>(first.model);

  /** The version a colour and model pick out (the model if made in that colour, else the first in stock). */
  const resolve = (c: string | null, m: string | null) => {
    const pool = colors.length > 0 ? variants.filter((v) => v.color === c) : variants;
    return pool.find((v) => v.model === m) ?? pool.find((v) => v.available > 0) ?? pool[0] ?? first;
  };
  const inColor = colors.length > 0 ? variants.filter((v) => v.color === color) : variants;
  const models = [...new Map(inColor.filter((v) => v.model).map((v) => [v.model!, v])).values()];
  const chosen = resolve(color, model);

  // Every pick moves the gallery to that version's photo, also a pick of the
  // version already chosen (the shopper may have browsed other photos since).
  const show = (c: string | null, m: string | null) => onVariantChange?.(resolve(c, m));
  const pickModel = (m: string | null) => {
    setModel(m);
    show(color, m);
  };

  const stockText = (n: number) => (n <= 0 ? t("availability.out") : n <= FEW ? t("availability.left", { count: formatCount(n, locale) }) : t("availability.in_stock"));
  const stockTone = (n: number) => (n <= 0 ? "text-destructive" : n <= FEW ? "text-brand-orange-strong" : "text-success");

  const pickColor = (name: string) => {
    setColor(name);
    const sameModel = variants.find((v) => v.color === name && v.model === model);
    const nextModel = sameModel ? model : (variants.find((v) => v.color === name && v.available > 0)?.model ?? variants.find((v) => v.color === name)?.model ?? null);
    if (!sameModel) setModel(nextModel);
    show(name, nextModel);
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs" data-testid="product-options">
      {description ? (
        <section className="border-b p-4" aria-label={t("description")}>
          <h2 className="mb-2 text-sm font-bold text-brand-orange-strong">{t("description")}</h2>
          <div
            className="max-h-48 overflow-y-auto overscroll-contain pe-2 text-sm leading-7 whitespace-pre-line text-foreground/90 [scrollbar-color:var(--brand-orange)_transparent] [scrollbar-width:thin]"
            tabIndex={0}
            data-testid="product-description"
          >
            {description}
          </div>
        </section>
      ) : null}

      {colors.length > 0 || models.length > 0 ? (
        <div className="space-y-4 border-b p-4">
          {colors.length > 0 ? (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">
                {t("color")}: <span className="font-normal text-muted-foreground">{color}</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {colors.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => pickColor(c.name)}
                    aria-pressed={c.name === color}
                    className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-3 text-sm", choice(c.name === color, c.available <= 0))}
                    data-testid="product-color"
                  >
                    {c.hex ? <span aria-hidden className={cn("inline-block size-5 rounded-full border shadow-inner transition-transform", c.name === color && "scale-110 ring-2 ring-brand-orange/40 ring-offset-1")} style={{ backgroundColor: c.hex }} /> : null}
                    {c.name}
                    {c.available <= 0 ? <span className="text-xs text-muted-foreground">({t("availability.out")})</span> : null}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          {models.length > 0 ? (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">{t("model")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {models.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => pickModel(v.model)}
                    aria-pressed={v.id === chosen.id}
                    className={cn("flex min-h-11 flex-col items-start rounded-lg border-2 px-3 py-2 text-start text-sm", choice(v.id === chosen.id, v.available <= 0))}
                    data-testid="product-model"
                  >
                    <span className="font-medium">{v.model}</span>
                    <span className={cn("text-xs", stockTone(v.available))}>{stockText(v.available)}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
      ) : null}

      <p className="px-4 pt-3 text-xs text-muted-foreground">
        {t("sku")}: <bdi dir="ltr" data-testid="product-sku">{chosen.sku}</bdi>
      </p>

      {/* Phones and tablets: fixed above the bottom menu bar. Desktop: the end of the box. */}
      <div
        className={cn(
          "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t bg-background/95 px-4 pt-2.5 pb-3 shadow-[0_-6px_20px_-6px_rgb(0_0_0/0.15)] backdrop-blur",
          "lg:static lg:z-auto lg:border-t-0 lg:bg-transparent lg:px-4 lg:pt-2 lg:pb-4 lg:shadow-none lg:backdrop-blur-none",
        )}
        data-testid="product-buy-bar"
      >
        <div className="mx-auto max-w-6xl space-y-2 lg:max-w-none">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
            <div data-testid="product-price">{chosen.price}</div>
            <p className={cn("text-sm font-medium", stockTone(chosen.available))} data-testid="product-availability">
              {stockText(chosen.available)}
            </p>
          </div>
          {chosen.available > 0 ? (
            <AddToCartForm key={chosen.id} variantId={chosen.id} minQty={chosen.minOrderQty} maxQty={Math.min(chosen.maxOrderQty ?? 99, chosen.available)} locale={locale} />
          ) : (
            <span aria-disabled="true" className="flex h-12 w-full cursor-not-allowed items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground" data-testid="product-out-of-stock">
              {t("availability.out")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
