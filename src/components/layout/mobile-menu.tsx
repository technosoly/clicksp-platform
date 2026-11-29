import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import type { MenuCategory } from "@/modules/catalog/service/storefront";
import type { ShopLink } from "@/modules/content/service/menus";
import { LanguageSwitcher } from "./language-switcher";
import { MenuLink } from "./menu-link";
import { SlidePanel } from "./slide-panel";

const row = "flex min-h-12 items-center px-4 font-medium hover:bg-accent";
const chevron = (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/**
 * Phone menu, sliding in from the reading start: product categories as an
 * accordion, then Shop / About / Contact, the owner's header links and the
 * language switcher.
 */
export async function MobileMenu({ categories, links, name }: { categories: MenuCategory[]; links: ShopLink[]; name: string }) {
  const t = await getTranslations("Header");
  return (
    <SlidePanel name="menu" side="start" label={t("menu")} closeLabel={t("closeMenu")} title={name} testId="mobile-menu">
      <nav aria-label={t("menu")} className="pb-4">
        <p className="px-4 pt-4 pb-2 text-xs font-semibold text-muted-foreground">{t("categories")}</p>
        {categories.length === 0 ? (
          <p className="px-4 pb-3 text-sm text-muted-foreground" data-testid="mobile-menu-empty">
            {t("categoriesEmpty")}
          </p>
        ) : (
          <ul className="divide-y border-y">
            {categories.map((c) =>
              c.children.length === 0 ? (
                <li key={c.id}>
                  <Link href={`/c/${c.slug}`} className={row} data-testid="mobile-menu-category">
                    {c.name}
                  </Link>
                </li>
              ) : (
                <li key={c.id}>
                  <details className="group">
                    <summary className={`${row} cursor-pointer list-none justify-between gap-2 [&::-webkit-details-marker]:hidden`} data-testid="mobile-menu-category">
                      <span>{c.name}</span>
                      {chevron}
                    </summary>
                    <ul className="bg-muted/50 pb-1">
                      <li>
                        <Link href={`/c/${c.slug}`} className="flex min-h-11 items-center ps-8 pe-4 text-sm font-semibold text-primary">
                          {t("allIn", { name: c.name })}
                        </Link>
                      </li>
                      {c.children.map((s) => (
                        <li key={s.id}>
                          <Link href={`/c/${s.slug}`} className="flex min-h-11 items-center ps-8 pe-4 text-sm hover:bg-accent">
                            {s.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ),
            )}
          </ul>
        )}
        <ul className="mt-3 divide-y border-y">
          <li>
            <Link href="/shop" className={row} data-testid="mobile-menu-shop">
              {t("shop")}
            </Link>
          </li>
          <li>
            <Link href="/about" className={row} data-testid="mobile-menu-about">
              {t("about")}
            </Link>
          </li>
          <li>
            <Link href="/contact" className={row} data-testid="mobile-menu-contact">
              {t("contact")}
            </Link>
          </li>
          {links.map((l, i) => (
            <li key={i}>
              <MenuLink link={l} className={row} testId="mobile-menu-link" />
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <span className="text-sm text-muted-foreground">{t("language")}</span>
          <LanguageSwitcher />
        </div>
      </nav>
    </SlidePanel>
  );
}
