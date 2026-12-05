import { PageLook } from "@/components/look/page-look";
import { SITE_OG_IMAGE } from "@/components/store/seo";
import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AboutIcon, type AboutIconName } from "@/components/store/info/about-icons";
import { RichBlocks } from "@/components/store/rich-blocks";
import { shopLocale } from "@/components/store/shop-locale";
import { shopInfoPage } from "@/modules/content/service/info-pages";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

/** The four promises, each with its own tone from the brand's warm palette (classes in globals.css). */
const VALUES: { key: AboutIconName; tone: string }[] = [
  { key: "genuine", tone: "about-tone-gold" },
  { key: "fitment", tone: "about-tone-orange" },
  { key: "shipping", tone: "about-tone-steel" },
  { key: "support", tone: "about-tone-red" },
];
const STORY = ["p1", "p2", "p3"] as const;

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
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  // The text written in the admin (Website > Content > About us) replaces the built-in story.
  const [written, t] = await Promise.all([shopInfoPage(locale, "about"), getTranslations("About")]);
  const story = written && !written.isFallback ? written : null;
  return (
    <div className="pb-16" data-look="about.page">
      <PageLook page="about" />
      <h1 className="sr-only" data-testid="about-heading">
        {t("title")}
      </h1>

      {/* The storefront at night; the statement starts inside the photo's bottom tenth. */}
      <div className="about-hero" data-look="about.hero">
        <div className="about-hero-inner">
          <div className="about-photo">
            <Image src="/about/storefront-night.webp" alt={t("photoAlt")} fill priority sizes="100vw" className="object-cover" />
          </div>
          <section className="about-statement mx-auto max-w-3xl px-5 text-center" aria-label={t("title")} data-look="about.statement" data-testid="about-statement">
            <p className="about-statement-lead text-[1.45rem] font-extrabold leading-[1.75] text-brand-charcoal sm:text-3xl sm:leading-[1.7] lg:text-[2.1rem]">{t("statement.lead")}</p>
            <span className="about-spark mt-6" aria-hidden="true" />
            <p className="about-statement-body mx-auto mt-6 max-w-[62ch] text-base leading-9 text-[#3c3f44] sm:text-lg sm:leading-10">{t("statement.body")}</p>
          </section>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4">
        <article className="mx-auto mt-14 max-w-3xl space-y-4 leading-8 sm:mt-20" lang={story?.lang} data-testid="about-story">
          {story ? (
            <RichBlocks blocks={story.blocks} />
          ) : (
            <>
              <h2 className="text-xl font-bold">{t("storyTitle")}</h2>
              {STORY.map((k) => (
                <p key={k}>{t(`story.${k}`)}</p>
              ))}
            </>
          )}
        </article>

        <section className="about-values mt-16 grid gap-4 sm:mt-20 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("valuesLabel")} data-testid="about-values">
          {VALUES.map((v) => (
            <div key={v.key} className={`about-glass ${v.tone} space-y-3 rounded-2xl p-5 sm:p-6`}>
              <span className="about-glass-icon flex size-12 items-center justify-center rounded-xl">
                <AboutIcon name={v.key} className="size-6" />
              </span>
              <h2 className="font-bold text-brand-charcoal">{t(`values.${v.key}.title`)}</h2>
              <p className="text-sm leading-7 text-[#45484d]">{t(`values.${v.key}.text`)}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
