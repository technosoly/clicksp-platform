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
}

/** At or below this many, the page says how many are left. */
const FEW = 5;

/**
 * Colour and model choice for a product with versions. The colour comes
 * first: picking it narrows the models to those made in that colour (with
 * their stock), and the price, stock and SKU follow the chosen version. The
 * server re-checks price, limits and stock when it is added to the cart.
 */
export function ProductOptions({ variants, locale }: { variants: OptionVariant[]; locale: "fa" | "en" }) {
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
  const first = variants.find((v) => v.available > 0) ?? variants[0]!;
  const [color, setColor] = useState<string | null>(first.color);
  const [model, setModel] = useState<string | null>(first.model);

  const inColor = colors.length > 0 ? variants.filter((v) => v.color === color) : variants;
  const models = [...new Map(inColor.filter((v) => v.model).map((v) => [v.model!, v])).values()];
  const chosen = inColor.find((v) => v.model === model) ?? inColor.find((v) => v.available > 0) ?? inColor[0] ?? first;

  const stockText = (n: number) => (n <= 0 ? t("availability.out") : n <= FEW ? t("availability.left", { count: formatCount(n, locale) }) : t("availability.in_stock"));

  const pickColor = (name: string) => {
    setColor(name);
    const sameModel = variants.find((v) => v.color === name && v.model === model);
    if (!sameModel) setModel(variants.find((v) => v.color === name && v.available > 0)?.model ?? variants.find((v) => v.color === name)?.model ?? null);
  };

  return (
    <div className="space-y-4" data-testid="product-options">
      {colors.length > 0 ? (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">
            {t("color")}: <span className="font-normal">{color}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => pickColor(c.name)}
                aria-pressed={c.name === color}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-3 text-sm",
                  c.name === color ? "border-brand-orange bg-accent" : "border-border hover:border-muted-foreground/50",
                  c.available <= 0 && "opacity-60",
                )}
                data-testid="product-color"
              >
                {c.hex ? <span aria-hidden className="inline-block size-5 rounded-full border" style={{ backgroundColor: c.hex }} /> : null}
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
                onClick={() => setModel(v.model)}
                aria-pressed={v.id === chosen.id}
                className={cn(
                  "flex min-h-11 flex-col items-start rounded-lg border-2 px-3 py-2 text-start text-sm",
                  v.id === chosen.id ? "border-brand-orange bg-accent" : "border-border hover:border-muted-foreground/50",
                  v.available <= 0 && "opacity-60",
                )}
                data-testid="product-model"
              >
                <span className="font-medium">{v.model}</span>
                <span className={cn("text-xs", v.available <= 0 ? "text-destructive" : v.available <= FEW ? "text-brand-orange-strong" : "text-success")}>{stockText(v.available)}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="space-y-2 rounded-lg border bg-card p-4">
        <div data-testid="product-price">{chosen.price}</div>
        <p className={cn("text-sm", chosen.available <= 0 ? "text-destructive" : chosen.available <= FEW ? "text-brand-orange-strong" : "text-success")} data-testid="product-availability">
          {stockText(chosen.available)}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("sku")}: <bdi dir="ltr" data-testid="product-sku">{chosen.sku}</bdi>
        </p>
        {chosen.available > 0 ? <AddToCartForm key={chosen.id} variantId={chosen.id} minQty={chosen.minOrderQty} maxQty={Math.min(chosen.maxOrderQty ?? 99, chosen.available)} /> : null}
      </div>
    </div>
  );
}
