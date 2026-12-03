"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/i18n/numbers";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { MAX_LINE_QUANTITY } from "@/modules/sales/domain/cart-rules";
import { quantityRange } from "@/modules/sales/domain/cart-quantities";
import { cn } from "@/lib/utils/cn";
import { useCart, useCartLine } from "./cart-state";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" } as const;
const noop = () => () => {};
/** True once React runs in the browser; before that the buttons post the form (works without JavaScript). */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * − quantity + for one cart line. Inside the line's form the buttons are
 * plain submit buttons, so the cart still works before JavaScript loads; once
 * it runs, a press changes the numbers at once and saves in the background.
 * `editable` shows a number field to type a quantity (the cart page).
 */
export function CartQuantityStepper({ variantId, editable = false, testIds }: { variantId: string; editable?: boolean; testIds: { decrease: string; increase: string; quantity: string } }) {
  const t = useTranslations("Cart");
  const { locale, setQuantity } = useCart();
  const line = useCartLine(variantId);
  const hydrated = useHydrated();
  // Text being typed, for the quantity it was typed over: a new quantity from the buttons or the server replaces it.
  const [draft, setDraft] = useState<{ over: number; text: string } | null>(null);
  if (!line) return null;
  const typed = draft && draft.over === line.quantity ? draft.text : null;
  const setTyped = (text: string | null) => setDraft(text === null ? null : { over: line.quantity, text });
  const { min, max } = quantityRange(line);

  const press = (event: MouseEvent<HTMLButtonElement>, next: number) => {
    event.preventDefault();
    setQuantity(variantId, next);
  };
  const commitTyped = () => {
    if (typed === null) return;
    const value = Number.parseInt(typed, 10);
    setTyped(null);
    if (Number.isSafeInteger(value)) setQuantity(variantId, Math.min(Math.max(value, 1), MAX_LINE_QUANTITY));
  };

  return (
    <div className="inline-flex items-center gap-2">
      <div className="inline-flex items-center rounded-md border" dir="ltr">
        <button
          type="submit"
          name="quantity"
          value={String(line.quantity - 1)}
          aria-label={t("decrease")}
          title={t("decrease")}
          disabled={line.quantity <= min}
          onClick={(e) => press(e, line.quantity - 1)}
          className="inline-flex size-9 items-center justify-center rounded-s-md hover:bg-accent disabled:opacity-40"
          data-testid={testIds.decrease}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" {...stroke}>
            <path d="M5 12h14" />
          </svg>
        </button>
        {editable ? (
          <>
            <label className="sr-only" htmlFor={`qty-${variantId}`}>
              {t("quantity")}
            </label>
            <input
              id={`qty-${variantId}`}
              name="typedQuantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LINE_QUANTITY}
              value={typed ?? String(line.quantity)}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={commitTyped}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                commitTyped();
              }}
              className="h-9 w-14 border-x bg-background text-center text-sm font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              data-testid={testIds.quantity}
            />
          </>
        ) : (
          <span className="min-w-8 text-center text-sm font-bold" aria-live="polite" data-testid={testIds.quantity}>
            {formatCount(line.quantity, locale)}
          </span>
        )}
        <button
          type="submit"
          name="quantity"
          value={String(line.quantity + 1)}
          aria-label={t("increase")}
          title={t("increase")}
          disabled={line.quantity >= max}
          onClick={(e) => press(e, line.quantity + 1)}
          className="inline-flex size-9 items-center justify-center rounded-e-md hover:bg-accent disabled:opacity-40"
          data-testid={testIds.increase}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" {...stroke}>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      {editable && !hydrated ? (
        <Button type="submit" name="intent" value="update" variant="outline" size="sm" data-testid="cart-line-update">
          {t("update")}
        </Button>
      ) : null}
    </div>
  );
}

/** The line's total at the quantity shown; "—" when the line can't be ordered as it is. */
export function CartLineTotal({ variantId, className, testId }: { variantId: string; className?: string; testId: string }) {
  const { locale, unit, saving } = useCart();
  const line = useCartLine(variantId);
  return (
    <p className={className} aria-busy={saving.has(variantId)} data-testid={testId}>
      {line?.lineTotal != null ? formatMoney(line.lineTotal, { locale, unit }) : "—"}
    </p>
  );
}

/** Why the line can't be ordered as it is, or why the last change was not saved. */
export function CartLineNotice({ variantId, className, testId }: { variantId: string; className?: string; testId?: string }) {
  const t = useTranslations("Cart");
  const { locale, errors } = useCart();
  const line = useCartLine(variantId);
  const error = errors[variantId];
  if (!line || (!line.problem && !error)) return null;
  return (
    <div className="space-y-0.5">
      {line.problem ? (
        <p role="alert" className={className} data-testid={testId}>
          {t(`problems.${line.problem}`, { min: formatCount(line.minQty, locale), max: formatCount(line.maxQty ?? 0, locale) })}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={className} data-testid="cart-line-error">
          {t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unexpected")}
        </p>
      ) : null}
    </div>
  );
}

export function CartSubtotal({ className, testId }: { className?: string; testId: string }) {
  const { cart, locale, unit, saving } = useCart();
  return (
    <span className={className} aria-busy={saving.size > 0} data-testid={testId}>
      {formatMoney(cart.subtotal, { locale, unit })}
    </span>
  );
}

/** Shows `ready` when every line can be ordered as shown, else `notReady`. */
export function CartReadiness({ ready, notReady }: { ready: ReactNode; notReady: ReactNode }) {
  return <>{useCart().cart.ready ? ready : notReady}</>;
}

/**
 * A link out of the cart (checkout, the cart page) that first saves any
 * quantity still waiting, so the next page reads what the customer saw.
 */
export function CartSavingLink({ href, onClick, className, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: "/checkout" | "/cart" }) {
  const { saving, flush } = useCart();
  const router = useRouter();
  const [waiting, setWaiting] = useState(false);
  return (
    <Link
      {...props}
      href={href}
      aria-disabled={waiting || undefined}
      className={cn(className, waiting && "pointer-events-none animate-pulse")}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || saving.size === 0) return;
        event.preventDefault();
        setWaiting(true);
        void flush().then(() => {
          setWaiting(false);
          router.push(href);
        });
      }}
    />
  );
}
