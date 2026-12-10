import { getTranslations, setRequestLocale } from "next-intl/server";
import { BuilderPage } from "@/components/builder/builder-page";
import { BrandLogos } from "@/components/store/brand-logos";
import { PageLook } from "@/components/look/page-look";
import { defaultHeroSlides } from "@/components/store/hero-defaults";
import { HeroSlider } from "@/components/store/hero-slider";
import { MainCategoryBox } from "@/components/store/main-category-box";
import { ProductGrid } from "@/components/store/product-grid";
import { ScrollHero } from "@/components/store/scroll-hero";
import { shopLocale } from "@/components/store/shop-locale";
import { shopHome } from "@/modules/catalog/service/storefront";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

// Catalog data changes from the admin; render per request.
export const dynamic = "force-dynamic";

const LATEST = 8;
const wrap = "mx-auto max-w-6xl space-y-3 px-4 py-5";

/**
 * The home page: the scroll-video header, the brand slider, the three main
 * categories, the latest products and, last, the logos of the brands in stock. Its wording and look (colours, sizes,
 * order of the parts, what shows on each screen size) are edited in the
 * page builder (Website > Page builder), Super Admin only: these four parts
 * are the page's built-in parts there, which can be moved, styled and
 * surrounded by new elements.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const [home, unit, t, ts, th, tSlides] = await Promise.all([
    shopHome(locale, { categories: 3, latest: LATEST }),
    getDisplayUnit(),
    getTranslations("Home"),
    getTranslations("Shop"),
    getTranslations("Header"),
    getTranslations({ locale, namespace: "Home.slider.defaults" }),
  ]);
  const categories = home.categories.slice(0, 3);
  return (
    <div className="flex flex-col" data-look="home.page">
      <PageLook page="home" />
      <h1 className="sr-only" data-testid="home-heading">
        {t("heading")}
      </h1>
      <BuilderPage
        page="home"
        locale={locale}
        natives={{
          "home.scrollHero": (
            <div data-look="home.hero">
              <ScrollHero />
            </div>
          ),
          "home.slider": (
            <div data-look="home.slider">
              <HeroSlider slides={defaultHeroSlides(tSlides, locale)} />
            </div>
          ),
          "home.categories": (
            <section aria-labelledby="home-categories-heading" className="mx-auto w-full max-w-7xl px-4 pt-10 pb-6 md:px-6 md:pt-14 lg:px-8" data-look="home.categories">
              {/* The three tiles speak for themselves; the heading is for screen readers only. */}
              <h2 id="home-categories-heading" className="sr-only">
                {ts("categories")}
              </h2>
              {categories.length === 0 ? (
                <p className="text-muted-foreground" data-testid="home-categories-empty">
                  {ts("categoriesEmpty")}
                </p>
              ) : (
                <ul className="mx-auto grid max-w-md grid-cols-1 gap-6 md:max-w-none md:grid-cols-3 md:gap-5 lg:gap-8" data-testid="home-categories">
                  {categories.map((c) => (
                    <MainCategoryBox key={c.id} name={c.name} href={`/c/${c.slug}`} renditions={c.renditions} cta={th("viewProducts")} />
                  ))}
                </ul>
              )}
            </section>
          ),
          "home.latest": (
            <section aria-labelledby="home-latest-heading" className={wrap} data-look="home.latest">
              <h2 id="home-latest-heading" className="text-xl font-bold" data-look="home.latestHeading">
                {ts("latest")}
              </h2>
              <ProductGrid products={home.latest} locale={locale} unit={unit} empty={ts("productsEmpty")} />
            </section>
          ),
        }}
      />
      {/* The brands in stock: always the last part of the page, right above the footer. */}
      <BrandLogos />
    </div>
  );
}
