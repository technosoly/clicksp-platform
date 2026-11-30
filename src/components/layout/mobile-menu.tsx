import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Link } from "@/lib/i18n/navigation";
import type { ShopLink } from "@/modules/content/service/menus";
import { LanguageSwitcher } from "./language-switcher";
import { isCategoryLink, MenuLink, notFixedPage } from "./menu-link";
import { SlidePanel } from "./slide-panel";

const row = "flex min-h-14 items-center gap-3 rounded-2xl px-3 font-medium transition-colors hover:bg-accent active:bg-accent";
const badge = (d: ReactNode) => (
  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {d}
    </svg>
  </span>
);
const SHOP = <><path d="M4 9h16l-1.2 10.2a1.5 1.5 0 0 1-1.5 1.3H6.7a1.5 1.5 0 0 1-1.5-1.3Z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></>;
const ABOUT = <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>;
const CONTACT = <path d="M5 4h3.5l1.8 4.5-2.3 1.4a11 11 0 0 0 6.1 6.1l1.4-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z" />;
const LINK = <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />;

/**
 * Phone menu, sliding in from the reading start (the right in Persian): Shop,
 * About and Contact with icons, any extra links the owner added to the header
 * menu (except links to product categories), and the language switcher. The
 * panel is slightly see-through. Product categories have their own sheet,
 * opened from the bottom tab bar.
 */
export async function MobileMenu({ links, name }: { links: ShopLink[]; name: string }) {
  const t = await getTranslations("Header");
  // Product categories have their own sheet, so links to them are left out here.
  const extra = links.filter((l) => notFixedPage(l) && !isCategoryLink(l));
  return (
    <SlidePanel translucent name="menu" side="start" label={t("menu")} closeLabel={t("closeMenu")} title={name} testId="mobile-menu">
      <nav aria-label={t("menu")} className="p-3">
        <ul className="space-y-1">
          <li>
            <Link href="/shop" className={row} data-testid="mobile-menu-shop">
              {badge(SHOP)}
              {t("shop")}
            </Link>
          </li>
          <li>
            <Link href="/about" className={row} data-testid="mobile-menu-about">
              {badge(ABOUT)}
              {t("about")}
            </Link>
          </li>
          <li>
            <Link href="/contact" className={row} data-testid="mobile-menu-contact">
              {badge(CONTACT)}
              {t("contact")}
            </Link>
          </li>
          {extra.map((l, i) => (
            <li key={i}>
              <MenuLink link={l} className={row} testId="mobile-menu-link">
                {badge(LINK)}
                {l.label}
              </MenuLink>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center justify-between gap-2 border-t px-3 pt-4">
          <span className="text-sm text-muted-foreground">{t("language")}</span>
          <LanguageSwitcher />
        </div>
      </nav>
    </SlidePanel>
  );
}
