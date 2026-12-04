"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { openPanel } from "@/components/layout/slide-panel";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { addToCartAction, type CartActionState } from "@/modules/sales/api/cart-actions";
import { QuantityStepper } from "./quantity-stepper";

/** Largest quantity the add forms offer; the server checks limits and stock again. */
const MAX_PICK = 99;

function CartIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2" />
      <circle cx="9.5" cy="20" r="1.2" />
      <circle cx="17.5" cy="20" r="1.2" />
    </svg>
  );
}

function AddButton({ label, pendingLabel, size, testId }: { label: string; pendingLabel: string; size: "card" | "lg"; testId?: string }) {
  const { pending } = useFormStatus();
  const card = size === "card";
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      aria-label={card ? (pending ? pendingLabel : label) : undefined}
      title={card ? label : undefined}
      className={cn(
        "group/add inline-flex min-w-0 items-center justify-center gap-2 rounded-lg bg-brand-orange-strong font-bold whitespace-nowrap text-white shadow-sm transition-all duration-200",
        "hover:-translate-y-px hover:bg-brand-orange hover:shadow-md hover:shadow-brand-orange/30 active:translate-y-0 active:scale-[0.98] active:shadow-sm",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-70",
        // On a phone card: a square cart button the height of the stepper; from tablets on, the button with its label.
        card ? "size-9 shrink-0 px-0 text-sm sm:h-10 sm:w-auto sm:flex-1 sm:px-3" : "h-12 flex-1 px-3 text-base",
      )}
      data-testid={testId}
    >
      <CartIcon className={cn("shrink-0 transition-transform group-hover/add:-rotate-6 group-hover/add:scale-110", card ? "size-[18px] sm:size-4" : "size-5", pending && "animate-pulse")} />
      <span className={cn("truncate", card && "hidden sm:inline")}>{pending ? pendingLabel : label}</span>
    </button>
  );
}

/**
 * Quantity (− n +) and "add to cart" for one variant. The stepper and the
 * button share one height. `page` is the product page (large, with a link to
 * the cart after adding); `card` is a product card in a grid: one row, the
 * stepper beside a square cart button on phones and a labelled button from
 * tablets on. The server checks price, limits and stock; a successful add
 * opens the cart drawer.
 */
export function AddToCartForm({
  variantId,
  minQty,
  maxQty,
  locale,
  variant = "page",
  className,
}: {
  variantId: string;
  minQty: number;
  maxQty: number | null;
  locale: "fa" | "en";
  variant?: "page" | "card";
  className?: string;
}) {
  const t = useTranslations("Cart");
  const [state, action] = useActionState<CartActionState, FormData>(addToCartAction, {});
  const min = Math.max(1, minQty);
  const max = Math.max(min, Math.min(maxQty ?? MAX_PICK, MAX_PICK));
  const [quantity, setQuantity] = useState(min);
  const size = variant === "page" ? "lg" : "card";
  // Each successful add returns a new state object, so the drawer opens every time.
  useEffect(() => {
    if (state.ok) openPanel("cart");
  }, [state]);
  const card = variant === "card";
  return (
    <form action={action} className={cn("space-y-2", className)} data-testid={card ? "card-add-to-cart" : "add-to-cart"}>
      <input type="hidden" name="variantId" value={variantId} />
      <div className={cn("flex items-stretch", card ? "gap-1.5 sm:gap-2" : "gap-2")}>
        <QuantityStepper
          value={quantity}
          min={min}
          max={max}
          onChange={setQuantity}
          locale={locale}
          size={size}
          className={card ? "min-w-0 flex-1 justify-between sm:flex-none" : undefined}
          testId={card ? "card-quantity" : "add-to-cart-quantity"}
        />
        <AddButton label={card ? t("addShort") : t("add")} pendingLabel={t("adding")} size={size} testId={card ? "card-add-submit" : "add-to-cart-submit"} />
      </div>
      {state.ok && !card ? (
        <p role="status" className="text-sm text-success" data-testid="add-to-cart-done">
          {t("added")}{" "}
          <Link href="/cart" className="font-semibold underline">
            {t("viewCart")}
          </Link>
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className={cn("text-destructive", card ? "text-xs" : "text-sm")} data-testid="add-to-cart-error">
          {t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : t("errors.unexpected")}
        </p>
      ) : null}
    </form>
  );
}
