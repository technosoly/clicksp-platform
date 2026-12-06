import { BuilderPage } from "@/components/builder/builder-page";
import { PageLook } from "@/components/look/page-look";
import { SITE_OG_IMAGE } from "@/components/store/seo";
import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AboutHeroScroll } from "@/components/store/info/about-hero-scroll";
import { AboutIcon, type AboutIconName } from "@/components/store/info/about-icons";
import { shopLocale } from "@/components/store/shop-locale";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

const VALUES: AboutIconName[] = ["genuine", "fitment", "shipping", "support"];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = shopLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "About" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: `/${locale}/about`, languages: { fa: "/fa/about", en: "/en/about", "x-default": "/fa/about" } },
    openGraph: { title: t("title"), description: t("description"), url: `/${locale}/about`, images: [SITE_OG_IMAGE] },
  };
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("About");
  const main = (
    <div className="about-page" data-look="about.page">
      <PageLook page="about" />
      <h1 className="sr-only" data-testid="about-heading">
        {t("title")}
      </h1>

      {/* The storefront at night with the statement below it; on desktop the statement rises over the photo as the page scrolls. */}
      <AboutHeroScroll>
        <div className="about-hero" data-look="about.hero">
          <div className="about-hero-inner">
            <div className="about-stage">
              <div className="about-photo">
                <Image src="/about/storefront-night-2.webp" alt={t("photoAlt")} fill priority sizes="100vw" className="object-cover" />
              </div>
              <section className="about-statement mx-auto max-w-4xl px-5" aria-label={t("title")} data-look="about.statement" data-testid="about-statement">
                <p className="about-statement-text text-brand-charcoal">{t("statement")}</p>
              </section>
            </div>
          </div>
        </div>

        <section className="about-values mx-auto grid max-w-6xl grid-cols-2 px-4 lg:grid-cols-4" aria-label={t("valuesLabel")} data-testid="about-values">
          {VALUES.map((key) => (
            <div key={key} className="about-glass">
              <span className="about-glass-icon">
                <AboutIcon name={key} />
              </span>
              <h2 className="about-glass-title font-bold text-brand-charcoal">{t(`values.${key}.title`)}</h2>
              <p className="about-glass-text text-muted-foreground">{t(`values.${key}.text`)}</p>
            </div>
          ))}
        </section>
      </AboutHeroScroll>
    </div>
  );
  return <BuilderPage page="about" locale={shopLocale(locale)} natives={{ "about.main": main }} />;
}
