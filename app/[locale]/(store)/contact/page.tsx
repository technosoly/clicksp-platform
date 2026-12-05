import { PageLook } from "@/components/look/page-look";
import { SITE_OG_IMAGE } from "@/components/store/seo";
import type { Metadata } from "next";
import { siteWording } from "@/components/layout/site-wording";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { Icon } from "@/components/store/info/icons";
import { BaladLogo, GoogleMapsLogo, InstagramLogo, NeshanLogo, WhatsAppLogo } from "@/components/store/info/brand-logos";
import { InstagramQr } from "@/components/store/info/instagram-qr";
import { StaticMap } from "@/components/store/info/static-map";
import { RichBlocks } from "@/components/store/rich-blocks";
import { shopLocale } from "@/components/store/shop-locale";
import { toFaDigits } from "@/lib/persian-text";
import { displayPhone, hasContactDetails, instagramHref, telHref, whatsappHref } from "@/modules/settings/domain/contact-info";
import { shopInfoPage } from "@/modules/content/service/info-pages";
import { shopContactInfo } from "@/modules/settings/service/contact-info";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = shopLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Contact" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: `/${locale}/contact`, languages: { fa: "/fa/contact", en: "/en/contact", "x-default": "/fa/contact" } },
    openGraph: { title: t("title"), description: t("description"), url: `/${locale}/contact`, images: [SITE_OG_IMAGE] },
  };
}

type Tone = "orange" | "green" | "pink" | "charcoal";
const TONES: Record<Tone, { ring: string; bar: string; chip: string }> = {
  orange: { ring: "hover:border-brand-orange/60 hover:shadow-brand-orange/15", bar: "bg-brand-orange", chip: "bg-brand-orange/10 text-brand-orange-strong" },
  green: { ring: "hover:border-[#25D366]/60 hover:shadow-[#25D366]/15", bar: "bg-[#25D366]", chip: "bg-[#25D366]/10" },
  pink: { ring: "hover:border-[#DD2A7B]/50 hover:shadow-[#DD2A7B]/15", bar: "bg-gradient-to-b from-[#F58529] via-[#DD2A7B] to-[#515BD4]", chip: "bg-[#DD2A7B]/10" },
  charcoal: { ring: "hover:border-brand-charcoal/40 hover:shadow-brand-charcoal/10", bar: "bg-brand-charcoal", chip: "bg-brand-charcoal/5 text-brand-charcoal" },
};

/** One contact box: a colored edge, icon chip and lift on hover, press feedback when it is a link. */
function InfoCard({ icon, tone, title, children, testId, href, external }: { icon: ReactNode; tone: Tone; title: string; children: ReactNode; testId: string; href?: string; external?: boolean }) {
  const t = TONES[tone];
  const body = (
    <>
      <span className={`absolute inset-y-0 start-0 w-1.5 ${t.bar}`} aria-hidden="true" />
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${t.chip}`}>{icon}</span>
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
        <div className="leading-7">{children}</div>
      </div>
    </>
  );
  const cls = `group relative flex items-center gap-4 overflow-hidden rounded-2xl border bg-card p-4 ps-6 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-lg sm:p-5 sm:ps-7 ${t.ring}`;
  return href ? (
    <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={`${cls} focus-visible:outline-2 focus-visible:outline-brand-orange active:scale-[0.98]`} data-testid={testId}>
      {body}
    </a>
  ) : (
    <section className={cls} data-testid={testId}>
      {body}
    </section>
  );
}

const MAP_LOGOS = { google: GoogleMapsLogo, balad: BaladLogo, neshan: NeshanLogo } as const;
const MAP_ORDER = ["google", "balad", "neshan"] as const;

export default async function ContactPage({ params }: Props) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const [c, extra, t, meta] = await Promise.all([shopContactInfo(), shopInfoPage(locale, "contact"), getTranslations("Contact"), siteWording(locale)]);
  const digits = (s: string) => (locale === "fa" ? toFaDigits(s) : s);
  // The English address and hours fall back to the Persian text, marked with lang.
  const address = locale === "en" && c.address.en ? { text: c.address.en, lang: "en" } : { text: c.address.fa, lang: "fa" };
  const hours = locale === "en" && c.hours.en ? { text: c.hours.en, lang: "en" } : { text: c.hours.fa, lang: "fa" };
  const mapLinks = MAP_ORDER.filter((p) => c.maps[p]);
  const jsonLd = hasContactDetails(c)
    ? {
        "@context": "https://schema.org",
        "@type": "Store",
        name: meta.name,
        ...(address.text ? { address: address.text } : {}),
        ...(c.phones.length > 0 ? { telephone: c.phones[0] } : {}),
        ...(c.email ? { email: c.email } : {}),
        ...(hours.text ? { openingHours: hours.text } : {}),
        ...(c.maps.google ? { hasMap: c.maps.google } : {}),
        ...(c.instagram ? { sameAs: [instagramHref(c.instagram)] } : {}),
      }
    : null;

  return (
    <div className="pb-10" data-look="contact.page">
      <PageLook page="contact" />
      <div className="bg-brand-charcoal text-brand-offwhite">
        <div className="mx-auto max-w-6xl space-y-3 px-4 pb-10 pt-5 sm:pb-14">
          <div className="[&_a]:text-brand-silver [&_nav]:text-brand-silver/80 [&_span[aria-current]]:text-brand-offwhite">
            <Breadcrumbs items={[{ name: t("title") }]} />
          </div>
          <p className="text-sm font-semibold text-brand-orange">{t("eyebrow")}</p>
          <h1 className="flex items-center gap-3 text-3xl font-extrabold sm:text-4xl" data-testid="contact-heading">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-orange text-white shadow-lg shadow-brand-orange/30 sm:size-12">
              <Icon name="phone" className="size-6" />
            </span>
            {t("title")}
          </h1>
          <p className="max-w-2xl leading-8 text-brand-silver">{t("intro")}</p>
        </div>
      </div>

      <div className="mx-auto -mt-6 grid max-w-6xl gap-4 px-4 sm:-mt-8 lg:grid-cols-5 lg:gap-6">
        <div className="space-y-4 lg:col-span-2">
          {!hasContactDetails(c) ? (
            <p className="rounded-xl border border-dashed border-brand-orange/50 bg-card p-4 text-sm leading-7 text-muted-foreground" data-testid="contact-not-set">
              {t("notSet")}
            </p>
          ) : null}
          {c.phones.map((p) => (
            <InfoCard
              key={p}
              icon={<Icon name="phone" className="size-6" />}
              tone="orange"
              title={t("phone")}
              href={telHref(p)}
              testId="contact-phone"
            >
              <span dir="ltr" className="block text-xl font-extrabold tracking-wider transition-colors group-hover:text-brand-orange-strong">
                {digits(displayPhone(p))}
              </span>
              <span className="text-xs text-muted-foreground">{t("callNow")}</span>
            </InfoCard>
          ))}
          {c.whatsapp ? (
            <InfoCard icon={<WhatsAppLogo className="size-8" />} tone="green" title={t("whatsapp")} href={whatsappHref(c.whatsapp)} external testId="contact-whatsapp">
              <span dir="ltr" className="block text-lg font-bold tracking-wider transition-colors group-hover:text-[#128C7E]">
                {digits(displayPhone(c.whatsapp))}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#128C7E]">
                {t("whatsappAction")}
                <Icon name="arrow" className="size-3.5 transition-transform group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
              </span>
            </InfoCard>
          ) : null}
          {c.instagram ? (
            <InfoCard icon={<InstagramLogo id="ig-card" className="size-8" />} tone="pink" title={t("instagram")} href={instagramHref(c.instagram)} external testId="contact-instagram">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <span dir="ltr" className="block break-all text-lg font-bold transition-colors group-hover:text-[#DD2A7B]">
                    @{c.instagram}
                  </span>
                  <span className="text-xs font-semibold text-[#C13584]">{t("instagramAction")}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{t("scanQr")}</span>
                </div>
                <span className="rounded-2xl bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#515BD4] p-[3px] shadow-md transition-transform duration-300 group-hover:scale-105">
                  <span className="block rounded-[13px] bg-white p-1">
                    <InstagramQr url={instagramHref(c.instagram)} label={t("instagramQr")} className="size-28 sm:size-32" />
                  </span>
                </span>
              </div>
            </InfoCard>
          ) : null}
          {address.text ? (
            <InfoCard icon={<Icon name="pin" className="size-6" />} tone="charcoal" title={t("address")} testId="contact-address">
              <p lang={address.lang} className="whitespace-pre-line font-semibold">
                {digits(address.text)}
              </p>
            </InfoCard>
          ) : null}
          {hours.text ? (
            <InfoCard icon={<Icon name="clock" className="size-6" />} tone="charcoal" title={t("hours")} testId="contact-hours">
              <p lang={hours.lang} className="whitespace-pre-line">
                {digits(hours.text)}
              </p>
            </InfoCard>
          ) : null}
          {c.email ? (
            <InfoCard icon={<Icon name="mail" className="size-6" />} tone="orange" title={t("email")} href={`mailto:${c.email}`} testId="contact-email">
              <span dir="ltr" className="break-all font-medium">
                {c.email}
              </span>
            </InfoCard>
          ) : null}
        </div>

        <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm lg:col-span-3" aria-labelledby="contact-map-title" data-testid="contact-map">
          <div className="relative min-h-80 w-full flex-1 sm:min-h-96 lg:min-h-[28rem]">
            <StaticMap />
            {c.maps.googleEmbed ? (
              // Lazy, and drawn over the static map: if Google is unreachable the drawn map stays visible.
              <iframe
                src={c.maps.googleEmbed}
                title={t("mapTitle")}
                className="absolute inset-0 size-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                allowFullScreen
                data-testid="contact-map-frame"
              />
            ) : null}
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <h2 id="contact-map-title" className="flex items-center gap-2 font-bold">
              <Icon name="map" className="size-5 text-brand-orange-strong" />
              {t("mapTitle")}
            </h2>
            {mapLinks.length > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">{t("mapHelp")}</p>
                <ul className="grid grid-cols-3 gap-2 sm:gap-3">
                  {mapLinks.map((p) => {
                    const Logo = MAP_LOGOS[p];
                    return (
                      <li key={p}>
                        <a
                          href={c.maps[p]}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          aria-label={t("openIn", { app: t(`maps.${p}`) })}
                          className="group flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border-2 bg-background p-2 text-sm font-bold shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-brand-orange hover:shadow-md active:scale-95 focus-visible:outline-2 focus-visible:outline-brand-orange sm:flex-row sm:gap-2"
                          data-testid={`contact-map-${p}`}
                        >
                          <Logo className="size-8 transition-transform duration-200 group-hover:scale-110" />
                          {t(`maps.${p}`)}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("mapSoon")}</p>
            )}
          </div>
        </section>
      </div>

      {extra && !extra.isFallback ? (
        <article lang={extra.lang} className="mx-auto mt-8 max-w-3xl space-y-4 px-4 leading-8" data-testid="contact-extra">
          <RichBlocks blocks={extra.blocks} />
        </article>
      ) : null}

      {jsonLd ? (
        // JSON-LD, with "<" escaped so text from the admin cannot close the script element.
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      ) : null}
    </div>
  );
}
