import { getLocale, getTranslations } from "next-intl/server";
import { CatalogImage } from "@/components/media/catalog-image";
import { categoryPhoto } from "@/components/store/category-photos";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import type { MenuCategory } from "@/modules/catalog/service/storefront";
import { CategoryAccordion } from "./category-accordion";
import { CategoryIcon } from "./category-icon";
import { SlidePanel } from "./slide-panel";

/**
 * Phone categories sheet, opened by the second item of the bottom tab bar.
 * Each root category is a tall dark card: its picture on the start side (the
 * owner's upload, else the main category's studio photo, else its icon), the
 * name beside it and an orange arrow at the end; a card with subcategories
 * opens as an accordion.
 * With no categories yet it shows a short note and a link to the shop.
 */
export async function MobileCategories({ categories }: { categories: MenuCategory[] }) {
  const [t, locale] = await Promise.all([getTranslations("Header"), getLocale()]);
  const items = categories.map((c) => {
    const photo = c.renditions.length > 0 ? undefined : categoryPhoto(c.name, c.slug);
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      icon:
        c.renditions.length > 0 ? (
          <CatalogImage renditions={c.renditions} alt="" sizes="5.5rem" width={240} className="size-full object-cover" />
        ) : photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP files; next/image optimization isn't needed
          <img src={photo.src} srcSet={photo.srcSet} sizes="5.5rem" width={480} height={480} alt="" loading="lazy" decoding="async" draggable={false} className="size-full object-cover" />
        ) : (
          <CategoryIcon name={c.name} slug={c.slug} className="size-8" />
        ),
      hasImage: c.renditions.length > 0 || photo !== undefined,
      count: c.children.length > 0 ? t("subcategoryCount", { count: formatCount(c.children.length, locale) }) : null,
      allLabel: t("allIn", { name: c.name }),
      children: c.children.map((s) => ({
        ...s,
        allLabel: t("allIn", { name: s.name }),
        openLabel: t("openSub", { name: s.name }),
        count: s.children.length > 0 ? formatCount(s.children.length, locale) : null,
      })),
    };
  });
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
