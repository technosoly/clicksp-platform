import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { SearchForm } from "@/components/store/search-form";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { shopMenuCategories } from "@/modules/catalog/service/storefront";
import { cartOwner } from "@/modules/sales/api/cart-owner";
import { shopMenu } from "@/modules/content/service/menus";
import { cartCount } from "@/modules/sales/service/cart";
import { LanguageSwitcher } from "./language-switcher";
import { MegaMenu } from "./mega-menu";
import { MenuLink } from "./menu-link";

const navLink = "inline-flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium";
const onLight = `${navLink} hover:bg-accent`;
const onDark = `${navLink} hover:bg-white/10`;

/**
 * Store header, in reading order (right to left in Persian, mirrored in
 * English): logo and name, search, Shop / About / Contact, cart, and the
 * language switcher at the far end. Below it, the mega-menu bar with the
 * product categories and any links the owner added to the header menu.
 */
export async function SiteHeader({ locale, name }: { locale: "fa" | "en"; name: string }) {
  const [count, links, categories, nav] = await Promise.all([
    cartOwner().then(cartCount),
    shopMenu("header", locale),
    shopMenuCategories(locale),
    getTranslations("Header"),
  ]);
  const pages = (className: string, testPrefix: string) => (
    <>
      <Link href="/shop" className={className} data-testid={`${testPrefix}-shop`}>
        {nav("shop")}
      </Link>
      <Link href="/about" className={className} data-testid={`${testPrefix}-about`}>
        {nav("about")}
      </Link>
      <Link href="/contact" className={className} data-testid={`${testPrefix}-contact`}>
        {nav("contact")}
      </Link>
    </>
  );
  return (
    <header className="relative border-b bg-background">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 lg:flex-nowrap lg:gap-x-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={name}>
          <Image src="/brand/logo-badge-96.webp" alt="" width={40} height={40} className="size-10 rounded-full" />
          <span className="text-lg font-bold" data-testid="header-site-name">{name}</span>
        </Link>
        <SearchForm
          className="order-last w-full lg:order-none lg:w-auto lg:max-w-md lg:flex-1"
          testId="header-search"
          placeholder={nav("searchPlaceholder")}
        />
        <nav className="hidden items-center gap-1 lg:flex" aria-label={nav("menu")}>
          {pages(onLight, "header")}
        </nav>
        <div className="ms-auto flex items-center gap-3 lg:gap-8">
          <div className="flex items-center gap-1">
            <Link href="/cart" className={`${onLight} gap-2`} aria-label={nav("cart")} data-testid="header-cart">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="9" cy="20" r="1.4" />
                <circle cx="18" cy="20" r="1.4" />
                <path d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2l1.7-7.3H6" />
              </svg>
              <span className="hidden sm:inline">{nav("cart")}</span>
              {count > 0 ? (
                <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground" data-testid="header-cart-count">
                  {formatCount(count, locale)}
                </span>
              ) : null}
            </Link>
            {/* Static link: the account page itself sends signed-out visitors to sign in. */}
            <Link href="/account" className={`${onLight} px-2`} aria-label={nav("account")} title={nav("account")} data-testid="header-account">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
            </Link>
          </div>
          <LanguageSwitcher compact />
        </div>
      </div>
      <div className="border-t bg-secondary text-secondary-foreground">
        {/* Scrolls sideways on phones instead of widening the page; the panel opens under the whole header. */}
        <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-2 py-1 [scrollbar-width:none]">
          <MegaMenu categories={categories} label={nav("categories")} empty={nav("categoriesEmpty")} allLabel={nav("allProducts")} />
          <nav className="flex items-center gap-1 lg:hidden" aria-label={nav("menu")}>
            {pages(onDark, "bar")}
          </nav>
          {links.length > 0 ? (
            <nav aria-label={nav("more")}>
              <ul className="flex items-center gap-1">
                {links.map((l, i) => (
                  <li key={i} className="shrink-0">
                    <MenuLink link={l} className="inline-flex min-h-10 items-center rounded-md px-3 text-sm hover:bg-white/10" testId="header-menu-link" />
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
