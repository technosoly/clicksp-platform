import { BuilderPage } from "@/components/builder/builder-page";
import { PageLook } from "@/components/look/page-look";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogImage, ImagePlaceholder } from "@/components/media/catalog-image";
import { CartSavingLink, CartLineNotice, CartLineTotal, CartQuantityStepper, CartReadiness, CartSubtotal } from "@/components/store/cart-line-controls";
import { Price } from "@/components/store/price";
import { shopLocale } from "@/components/store/shop-locale";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { updateCartLineAction } from "@/modules/sales/api/cart-actions";
import { cartOwner } from "@/modules/sales/api/cart-owner";
import { viewCart } from "@/modules/sales/service/cart";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Cart" });
  return { title: t("title"), robots: { index: false } };
}

export default async function CartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const [t, unit, cart] = await Promise.all([getTranslations("Cart"), getDisplayUnit(), cartOwner().then((owner) => viewCart(owner, locale))]);

  const main = (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6" data-look="cart.page">
      <PageLook page="cart" />
      <h1 className="text-2xl font-extrabold" data-look="cart.heading">{t("title")}</h1>
      {cart.lines.length === 0 ? (
        <div className="space-y-3 rounded-lg border p-6 text-center" data-testid="cart-empty">
          <p>{t("empty")}</p>
          <Button asChild variant="outline">
            <Link href="/shop">{t("continue")}</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
          <ul className="divide-y rounded-lg border" data-testid="cart-lines">
            {cart.lines.map((line) => (
              <li key={line.variantId} className="flex gap-3 p-3" data-testid="cart-line">
                <div className="w-20 shrink-0">
                  {line.item && line.item.image.renditions.length > 0 ? (
                    <CatalogImage renditions={line.item.image.renditions} alt={line.item.image.alt} sizes="80px" width={320} className="aspect-square rounded-md border" />
                  ) : (
                    <ImagePlaceholder label={line.item?.title ?? ""} className="rounded-md border" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  {line.item ? (
                    <Link href={`/p/${line.item.slug}`} className="font-semibold hover:underline" data-testid="cart-line-title">
                      {line.item.title}
                    </Link>
                  ) : (
                    <p className="font-semibold text-muted-foreground">{t("unavailableItem")}</p>
                  )}
                  {line.item ? (
                    <p className="text-sm text-muted-foreground">
                      <span dir="ltr">{line.item.sku}</span> · <Price amount={line.item.price} compareAt={line.item.compareAtPrice} locale={locale} unit={unit} />
                    </p>
                  ) : null}
                  <CartLineNotice variantId={line.variantId} className="text-sm text-destructive" testId="cart-line-problem" />
                  <form action={updateCartLineAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="variantId" value={line.variantId} />
                    {line.item ? (
                      <CartQuantityStepper variantId={line.variantId} editable testIds={{ decrease: "cart-line-decrease", increase: "cart-line-increase", quantity: "cart-line-quantity" }} />
                    ) : null}
                    <Button type="submit" name="intent" value="remove" variant="ghost" size="sm" data-testid="cart-line-remove">
                      {t("remove")}
                    </Button>
                  </form>
                </div>
                <CartLineTotal variantId={line.variantId} className="shrink-0 text-end font-bold" testId="cart-line-total" />
              </li>
            ))}
          </ul>
          <aside className="h-fit space-y-3 rounded-lg border bg-card p-4" data-testid="cart-summary">
            <div className="flex items-baseline justify-between gap-2">
              <span>{t("subtotal")}</span>
              <CartSubtotal className="text-lg font-extrabold" testId="cart-subtotal" />
            </div>
            <p className="text-xs text-muted-foreground">{t("shippingLater")}</p>
            <CartReadiness
              ready={
                <Button asChild className="w-full" data-testid="cart-checkout">
                  <CartSavingLink href="/checkout">{t("checkout")}</CartSavingLink>
                </Button>
              }
              notReady={
                <p className="text-sm text-destructive" data-testid="cart-not-ready">
                  {t("fixProblems")}
                </p>
              }
            />
          </aside>
        </div>
      )}
    </div>
  );
  return <BuilderPage page="cart" locale={locale} natives={{ "cart.main": main }} />;
}
