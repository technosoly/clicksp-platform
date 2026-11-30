import Image from "next/image";
import type React from "react";
import { getTranslations } from "next-intl/server";
import { SearchForm } from "@/components/store/search-form";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";
import { Link } from "@/lib/i18n/navigation";
import { shopMenuCategories } from "@/modules/catalog/service/storefront";
import { shopMenu } from "@/modules/content/service/menus";
import { AccountMenu } from "./account-menu";
import { LanguageSwitcher } from "./language-switcher";
import { MegaMenu } from "./mega-menu";
import { CategoryIcon } from "./category-icon";
import { isCategoryLink, MenuLink, notFixedPage } from "./menu-link";
import { MobileCategories } from "./mobile-categories";
import { MobileMenu } from "./mobile-menu";
import { SearchToggle } from "./search-toggle";
import { PanelTrigger } from "./slide-panel";

/** One top bar item: its own bordered box with an icon, lifting and turning orange on hover. */
const topItem =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-brand-charcoal/15 bg-card px-2.5 text-[13px] font-medium shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-brand-orange hover:bg-brand-orange/10 hover:text-brand-orange-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-orange active:translate-y-0 active:scale-[0.97]";
/** A language button: the same box at about half the size. */
const langItem = cn(topItem, "h-7 gap-1 rounded-md px-1.5 text-[11px] [&_svg]:size-3");
/** One link of the categories bar: a separate outlined box on the dark bar, filled orange on hover. */
const barItem =
  "inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-4 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-brand-orange hover:bg-brand-orange-strong hover:text-white hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-orange active:translate-y-0 active:scale-[0.97]";

const icon = (d: React.ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);
const SHOP_ICON = icon(<><path d="M4 9h16l-1.2 10.2a1.5 1.5 0 0 1-1.5 1.3H6.7a1.5 1.5 0 0 1-1.5-1.3Z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></>);
const ABOUT_ICON = icon(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>);
const CONTACT_ICON = icon(<path d="M5 4h3.5l1.8 4.5-2.3 1.4a11 11 0 0 0 6.1 6.1l1.4-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z" />);
const LINK_ICON = icon(<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />);

/**
 * Store header, in reading order (right to left in Persian, mirrored in
 * English): logo and name, search, Shop / About / Contact, cart, and the
 * language switcher at the far end. Below it, the categories bar: the product
 * categories mega menu and any other links the owner added to the header menu
 * (links to Shop / About / Contact are left out, as the top bar has them).
 *
 * Phones (below lg) get an app-style header instead: the menu button at the
 * reading start opens a side menu (Shop / About / Contact), then the logo, a
 * search icon and the cart at the end. The bottom tab bar (rendered by the
 * store layout) opens the categories sheet.
 */
export async function SiteHeader({ locale, name, count, customer }: { locale: "fa" | "en"; name: string; count: number; customer: { name: string | null; phone: string } | null }) {
  const [allLinks, categories, nav] = await Promise.all([
    shopMenu("header", locale),
    shopMenuCategories(locale),
    getTranslations("Header"),
  ]);
  // Shop / About / Contact live in the top bar only, never again in the categories bar.
  const links = allLinks.filter(notFixedPage);
  const pages = (className: string, testPrefix: string) => (
    <>
      <Link href="/shop" className={className} data-testid={`${testPrefix}-shop`}>
        {SHOP_ICON}
        {nav("shop")}
      </Link>
      <Link href="/about" className={className} data-testid={`${testPrefix}-about`}>
        {ABOUT_ICON}
        {nav("about")}
      </Link>
      <Link href="/contact" className={className} data-testid={`${testPrefix}-contact`}>
        {CONTACT_ICON}
        {nav("contact")}
      </Link>
    </>
  );
  const cartIcon = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
      <path d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2l1.7-7.3H6" />
    </svg>
  );
  return (
    <header className="relative border-b bg-background max-lg:sticky max-lg:top-0 max-lg:z-50">
      <div className="relative flex h-14 items-center gap-1 px-2 lg:hidden" data-testid="mobile-header">
        <PanelTrigger panel="menu" label={nav("openMenu")} className="inline-flex size-10 shrink-0 items-center justify-center rounded-md hover:bg-accent" testId="mobile-menu-toggle">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </PanelTrigger>
        <Link href="/" className="flex min-w-0 items-center gap-2" aria-label={name}>
          <Image src="/brand/logo-badge-96.webp" alt="" width={36} height={36} className="size-9 shrink-0 rounded-full" />
          <span className="truncate font-bold">{name}</span>
        </Link>
        <div className="ms-auto flex shrink-0 items-center">
          <SearchToggle label={nav("search")}>
            <SearchForm testId="mobile-search" placeholder={nav("searchPlaceholder")} />
          </SearchToggle>
          <PanelTrigger panel="cart" href="/cart" label={nav("cart")} className="relative inline-flex size-10 items-center justify-center rounded-md hover:bg-accent" testId="mobile-header-cart">
            {cartIcon}
            {count > 0 ? (
              <span className="absolute top-0.5 end-0.5 min-w-[1.1rem] rounded-full bg-primary px-1 text-center text-[10px] leading-[1.1rem] text-primary-foreground">
                {formatCount(count, locale)}
              </span>
            ) : null}
          </PanelTrigger>
        </div>
      </div>
      <MobileMenu links={links} name={name} />
      <MobileCategories categories={categories} />
      <div className="mx-auto hidden max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 lg:flex lg:flex-nowrap lg:gap-x-4">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={name}>
          <Image src="/brand/logo-badge-96.webp" alt="" width={40} height={40} className="size-10 rounded-full" />
          <span className="text-lg font-bold" data-testid="header-site-name">{name}</span>
        </Link>
        <SearchForm
          className="order-last w-full lg:order-none lg:w-auto lg:min-w-0 lg:max-w-md lg:flex-1"
          testId="header-search"
          compact
          placeholder={nav("searchPlaceholder")}
        />
        <nav className="hidden items-center gap-2 lg:flex" aria-label={nav("menu")}>
          {pages(topItem, "header")}
        </nav>
        <div className="ms-auto flex items-center gap-2 lg:gap-4">
          <div className="flex items-center gap-2">
            <PanelTrigger panel="cart" href="/cart" className={topItem} label={nav("cart")} testId="header-cart">
              {cartIcon}
              <span>{nav("cart")}</span>
              {count > 0 ? (
                <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground" data-testid="header-cart-count">
                  {formatCount(count, locale)}
                </span>
              ) : null}
            </PanelTrigger>
            <AccountMenu className={topItem} locale={locale} customer={customer} />
          </div>
          <span aria-hidden="true" className="h-7 w-px bg-brand-charcoal/15" />
          <LanguageSwitcher boxed itemClassName={langItem} />
        </div>
      </div>
      <div className="hidden border-t bg-secondary text-secondary-foreground lg:block">
        {/* Scrolls sideways on phones instead of widening the page; the panel opens under the whole header. */}
        <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-2 py-1.5 [scrollbar-width:none]">
          <MegaMenu
            categories={categories}
            label={nav("categories")}
            empty={nav("categoriesEmpty")}
            soon={nav("subcategoriesSoon")}
            allLabels={Object.fromEntries(categories.map((c) => [c.id, nav("allIn", { name: c.name })]))}
          />
          {links.length > 0 ? (
            <nav aria-label={nav("more")} className="border-s border-white/15 ps-2">
              <ul className="flex items-center gap-2">
                {links.map((l, i) => (
                  <li key={i} className="shrink-0">
                    <MenuLink link={l} className={barItem} testId="header-menu-link">
                      {isCategoryLink(l) ? <CategoryIcon name={l.label} slug={l.href.kind === "internal" ? l.href.path : ""} className="size-4.5 shrink-0" /> : LINK_ICON}
                      {l.label}
                    </MenuLink>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </div>
    </header>
  );
}
