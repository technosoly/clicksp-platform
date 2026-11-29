import { getTranslations } from "next-intl/server";
import { SlidePanel } from "@/components/layout/slide-panel";
import { CatalogImage, ImagePlaceholder } from "@/components/media/catalog-image";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney, type DisplayUnit } from "@/lib/money";
import { updateCartLineAction } from "@/modules/sales/api/cart-actions";
import type { CartView } from "@/modules/sales/service/cart";
import { CartLineButton } from "./cart-line-button";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" } as const;

/**
 * Cart drawer on every screen size, sliding in from the reading end (left in
 * Persian). Opens after "add to cart" and from the cart icons. Quantity and
 * remove buttons post to the same server action as the cart page, which
 * refreshes the page data, so the drawer and the header counts update in place.
 */
export async function CartDrawer({ cart, locale, unit }: { cart: CartView; locale: "fa" | "en"; unit: DisplayUnit }) {
  const t = await getTranslations("Cart");
  const title = (
    <span>
      {t("drawerTitle")}
      {cart.count > 0 ? <span className="ms-1 text-sm font-normal text-muted-foreground">({formatCount(cart.count, locale)})</span> : null}
    </span>
  );
  const footer =
    cart.lines.length === 0 ? null : (
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <span>{t("subtotal")}</span>
          <span className="text-lg font-extrabold" data-testid="cart-drawer-subtotal">
            {formatMoney(cart.subtotal, { locale, unit })}
          </span>
        </div>
        {cart.ready ? null : <p className="text-sm text-destructive">{t("fixProblems")}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" data-testid="cart-drawer-view">
            <Link href="/cart">{t("drawerViewCart")}</Link>
          </Button>
          {cart.ready ? (
            <Button asChild data-testid="cart-drawer-checkout">
              <Link href="/checkout">{t("drawerCheckout")}</Link>
            </Button>
          ) : (
            <Button disabled>{t("drawerCheckout")}</Button>
          )}
        </div>
      </div>
    );
  return (
    <SlidePanel name="cart" side="end" label={t("drawerTitle")} closeLabel={t("close")} title={title} footer={footer} testId="cart-drawer">
      {cart.lines.length === 0 ? (
        <div className="space-y-4 p-6 text-center" data-testid="cart-drawer-empty">
          <p>{t("empty")}</p>
          <Button asChild variant="outline">
            <Link href="/shop">{t("continue")}</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y">
          {cart.lines.map((line) => (
            <li key={line.variantId} className="flex gap-3 p-4" data-testid="cart-drawer-line">
              <div className="w-16 shrink-0">
                {line.item && line.item.image.renditions.length > 0 ? (
                  <CatalogImage renditions={line.item.image.renditions} alt={line.item.image.alt} sizes="64px" width={320} className="aspect-square rounded-md border" />
                ) : (
                  <ImagePlaceholder label={line.item?.title ?? ""} className="rounded-md border" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                {line.item ? (
                  <Link href={`/p/${line.item.slug}`} className="line-clamp-2 text-sm font-semibold hover:underline">
                    {line.item.title}
                  </Link>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("unavailableItem")}</p>
                )}
                {line.problem ? (
                  <p role="alert" className="text-xs text-destructive">
                    {t(`problems.${line.problem}`, { min: formatCount(line.item?.minQty ?? 1, locale), max: formatCount(line.item?.maxQty ?? 0, locale) })}
                  </p>
                ) : null}
                <form action={updateCartLineAction} className="flex items-center justify-between gap-2">
                  <input type="hidden" name="variantId" value={line.variantId} />
                  {line.item ? (
                    <div className="inline-flex items-center rounded-md border" dir="ltr">
                      <CartLineButton name="quantity" value={String(line.quantity - 1)} label={t("decrease")} disabled={line.quantity <= Math.max(1, line.item.minQty)} className="rounded-s-md hover:bg-accent" testId="cart-drawer-decrease">
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" {...stroke}><path d="M5 12h14" /></svg>
                      </CartLineButton>
                      <span className="min-w-8 text-center text-sm font-bold" data-testid="cart-drawer-quantity">
                        {formatCount(line.quantity, locale)}
                      </span>
                      <CartLineButton name="quantity" value={String(line.quantity + 1)} label={t("increase")} disabled={line.quantity >= Math.min(line.item.maxQty ?? 99, 99)} className="rounded-e-md hover:bg-accent" testId="cart-drawer-increase">
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" {...stroke}><path d="M12 5v14M5 12h14" /></svg>
                      </CartLineButton>
                    </div>
                  ) : (
                    <span />
                  )}
                  <CartLineButton name="intent" value="remove" label={t("remove")} className="rounded-md text-muted-foreground hover:bg-accent hover:text-destructive" testId="cart-drawer-remove">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" {...stroke} strokeWidth={1.8}>
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                    </svg>
                  </CartLineButton>
                </form>
                <p className="text-sm font-bold" data-testid="cart-drawer-line-total">
                  {line.lineTotal !== null ? formatMoney(line.lineTotal, { locale, unit }) : "—"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SlidePanel>
  );
}
