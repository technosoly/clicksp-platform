import { getTranslations } from "next-intl/server";
import { SlidePanel } from "@/components/layout/slide-panel";
import { CatalogImage, ImagePlaceholder } from "@/components/media/catalog-image";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { updateCartLineAction } from "@/modules/sales/api/cart-actions";
import type { CartView } from "@/modules/sales/service/cart";
import { CartLineButton } from "./cart-line-button";
import { CartSavingLink, CartLineNotice, CartLineTotal, CartQuantityStepper, CartReadiness, CartSubtotal } from "./cart-line-controls";

const stroke = { fill: "none", stroke: "currentColor", strokeLinecap: "round" } as const;

/**
 * Cart drawer on every screen size, sliding in from the reading end (left in
 * Persian). Opens after "add to cart" and from the cart icons. Quantity and
 * the totals are client islands on the shared cart state (see `cart-state.tsx`):
 * + and − change the numbers at once and save in the background. Remove posts
 * the form, which refreshes the page data so the header counts update too.
 */
export async function CartDrawer({ cart, locale }: { cart: CartView; locale: "fa" | "en" }) {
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
          <CartSubtotal className="text-lg font-extrabold" testId="cart-drawer-subtotal" />
        </div>
        <CartReadiness ready={null} notReady={<p className="text-sm text-destructive">{t("fixProblems")}</p>} />
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" data-testid="cart-drawer-view">
            <CartSavingLink href="/cart">{t("drawerViewCart")}</CartSavingLink>
          </Button>
          <CartReadiness
            ready={
              <Button asChild data-testid="cart-drawer-checkout">
                <CartSavingLink href="/checkout">{t("drawerCheckout")}</CartSavingLink>
              </Button>
            }
            notReady={<Button disabled>{t("drawerCheckout")}</Button>}
          />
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
                <CartLineNotice variantId={line.variantId} className="text-xs text-destructive" />
                <form action={updateCartLineAction} className="flex items-center justify-between gap-2">
                  <input type="hidden" name="variantId" value={line.variantId} />
                  {line.item ? (
                    <CartQuantityStepper variantId={line.variantId} testIds={{ decrease: "cart-drawer-decrease", increase: "cart-drawer-increase", quantity: "cart-drawer-quantity" }} />
                  ) : (
                    <span />
                  )}
                  <CartLineButton name="intent" value="remove" label={t("remove")} className="rounded-md text-muted-foreground hover:bg-accent hover:text-destructive" testId="cart-drawer-remove">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" {...stroke} strokeWidth={1.8}>
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                    </svg>
                  </CartLineButton>
                </form>
                <CartLineTotal variantId={line.variantId} className="text-sm font-bold" testId="cart-drawer-line-total" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </SlidePanel>
  );
}
