import { getLocale, getTranslations } from "next-intl/server";
import { CatalogImage } from "@/components/media/catalog-image";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import type { MenuCategory } from "@/modules/catalog/service/storefront";
import { CategoryAccordion } from "./category-accordion";
import { CategoryIcon } from "./category-icon";
import { SlidePanel } from "./slide-panel";

/**
 * Phone categories sheet, opened by the second item of the bottom tab bar.
 * Each root category is its own card with an icon (its picture when the
 * owner uploaded one); a card with subcategories opens as an accordion.
 * With no categories yet it shows a short note and a link to the shop.
 */
export async function MobileCategories({ categories }: { categories: MenuCategory[] }) {
  const [t, locale] = await Promise.all([getTranslations("Header"), getLocale()]);
  const items = categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    icon:
      c.renditions.length > 0 ? (
        <CatalogImage renditions={c.renditions} alt="" sizes="2.75rem" width={96} className="size-full rounded-xl object-cover" />
      ) : (
        <CategoryIcon name={c.name} slug={c.slug} className="size-6" />
      ),
    hasImage: c.renditions.length > 0,
    count: c.children.length > 0 ? t("subcategoryCount", { count: formatCount(c.children.length, locale) }) : null,
    allLabel: t("allIn", { name: c.name }),
    children: c.children.map((s) => ({
      ...s,
      allLabel: t("allIn", { name: s.name }),
      openLabel: t("openSub", { name: s.name }),
      count: s.children.length > 0 ? formatCount(s.children.length, locale) : null,
    })),
  }));
  return (
    <SlidePanel name="categories" side="bottom" label={t("categories")} closeLabel={t("closeMenu")} title={t("categories")} testId="mobile-categories">
      <div className="px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-6 text-center" data-testid="mobile-categories-empty">
            <p className="text-sm text-muted-foreground">{t("categoriesEmpty")}</p>
            <Link href="/shop" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">
              {t("allProducts")}
            </Link>
          </div>
        ) : (
          <CategoryAccordion items={items} />
        )}
      </div>
    </SlidePanel>
  );
}
