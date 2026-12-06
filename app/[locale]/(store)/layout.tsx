import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { BuilderRegion, GlobalCodeFrame } from "@/components/builder/builder-page";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { FooterSlot } from "@/components/layout/footer-slot";
import { PageLook } from "@/components/look/page-look";
import { SiteFooter } from "@/components/layout/site-footer";
import { MobileTabBar } from "@/components/layout/mobile-tab-bar";
import { SiteHeader } from "@/components/layout/site-header";
import { siteWording } from "@/components/layout/site-wording";
import { CartDrawer } from "@/components/store/cart-drawer";
import { CartStateProvider } from "@/components/store/cart-state";
import { SITE_OG_IMAGE } from "@/components/store/seo";
import { VisitBeacon } from "@/components/store/visit-beacon";
import { shopLocale } from "@/components/store/shop-locale";
import { currentCustomer } from "@/modules/identity/service/current-customer";
import { cartOwner } from "@/modules/sales/api/cart-owner";
import { cartNumbers, viewCart } from "@/modules/sales/service/cart";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

/** Name, home title and description as the owner set them in Site settings (built-in wording otherwise). */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const site = await siteWording(shopLocale(locale));
  return {
    title: { default: site.seoTitle, template: `%s | ${site.name}` },
    description: site.seoDescription,
    applicationName: site.name,
    openGraph: { siteName: site.name, locale: locale === "en" ? "en_US" : "fa_IR", type: "website", images: [SITE_OG_IMAGE] },
  };
}

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // Layouts render independently of pages, so each one sets the locale. The
  // header reads the cart cookie, so store pages render per request.
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  // The cart is read once here for the header badges and the cart drawer. Its
  // numbers seed the browser's cart state, shared by the drawer and the cart page.
  const [site, cart, unit, customer] = await Promise.all([siteWording(locale), cartOwner().then((owner) => viewCart(owner, locale)), getDisplayUnit(), currentCustomer()]);
  return (
    <CartStateProvider initial={cartNumbers(cart)} locale={locale} unit={unit}>
      {/* Bottom padding keeps the page clear of the phone tab bar. */}
      <div className="flex min-h-dvh flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* The published look of the whole site, the header, the top bar and the footer (page appearance editor). */}
        <PageLook pages={["site", "header", "topbar", "footer"]} />
        {/* The header and footer as the page builder made them (by default: the built-in ones). */}
        <BuilderRegion
          region="header"
          locale={locale}
          natives={{
            announcement: site.announcement ? <AnnouncementBar announcement={site.announcement} /> : null,
            header: <SiteHeader locale={locale} name={site.name} count={cart.count} customer={customer ? { name: customer.name, phone: customer.phone } : null} />,
          }}
        />
        <main id="main" className="flex-1">
          {children}
        </main>
        <BuilderRegion
          region="footer"
          locale={locale}
          natives={{
            footer: (
              <FooterSlot>
                <SiteFooter site={site} />
              </FooterSlot>
            ),
          }}
        />
        <MobileTabBar count={cart.count} />
        <GlobalCodeFrame />
        <CartDrawer cart={cart} locale={locale} />
        <VisitBeacon />
      </div>
    </CartStateProvider>
  );
}
