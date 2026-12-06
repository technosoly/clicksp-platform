import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { shopLocale } from "@/components/store/shop-locale";
import { InstagramLogo, WhatsAppLogo } from "@/components/store/info/brand-logos";
import { Icon } from "@/components/store/info/icons";
import { Link } from "@/lib/i18n/navigation";
import { shopInfoPageLinks } from "@/modules/content/service/info-pages";
import { toFaDigits } from "@/lib/persian-text";
import { displayPhone, instagramHref, telHref, whatsappHref } from "@/modules/settings/domain/contact-info";
import { shopContactInfo } from "@/modules/settings/service/contact-info";
import type { SiteWording } from "./site-wording";

const heading = "mb-4 text-base font-extrabold text-white";
const quickLink =
  "group inline-flex min-h-9 items-center gap-2 text-sm text-white/80 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange";
const socialLink =
  "inline-flex min-h-10 items-center gap-3 text-sm text-white/85 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange";

/**
 * The store footer: the logo and site name at the start side, quick access links, social links (Instagram, WhatsApp,
 * the phone numbers and the store address), a framed space kept for the Enamad trust badge, and
 * the written information pages (privacy) in a small bottom corner.
 * Social links come from the footer's own settings, else the contact details;
 * nothing is shown for a network that hasn't been set.
 */
export async function SiteFooter({ site }: { site: SiteWording }) {
  const [t, locale] = await Promise.all([getTranslations("Footer"), getLocale()]);
  const [links, contact] = await Promise.all([shopInfoPageLinks(shopLocale(locale)), shopContactInfo()]);
  const digits = (v: string) => (locale === "fa" ? toFaDigits(v) : v);
  const social = (network: "instagram" | "whatsapp") => site.social.find((s) => s.network === network)?.url;
  const instagram = social("instagram") ?? (contact.instagram ? instagramHref(contact.instagram) : null);
  const whatsapp = social("whatsapp") ?? (contact.whatsapp ? whatsappHref(contact.whatsapp) : null);
  // The store address; the English one falls back to the Persian text, marked with lang.
  const address =
    locale === "en" && contact.address.en ? { text: contact.address.en, lang: "en" } : contact.address.fa ? { text: contact.address.fa, lang: "fa" } : null;
  const pages = links.filter((l) => l.key !== "about" && l.key !== "contact");

  return (
    <footer className="bg-brand-charcoal text-brand-offwhite" data-look="footer.bar">
      <div className="mx-auto max-w-6xl px-4 pt-10 pb-6" data-look="footer.inner">
        <div className="grid grid-cols-2 items-start gap-x-6 gap-y-8 sm:grid-cols-[auto_1fr_1fr_auto] sm:gap-x-10">
          <Link href="/" className="col-span-2 flex flex-col items-center gap-3 sm:col-span-1 sm:self-center" data-look="footer.brand">
            <Image
              src="/brand/clicksp-logo-512.webp"
              alt=""
              width={512}
              height={512}
              sizes="(min-width: 640px) 176px, 128px"
              className="size-32 rounded-full object-contain ring-1 ring-white/15 sm:size-44"
              data-look="footer.logo"
            />
            <span className="text-lg font-extrabold text-white sm:text-xl" data-testid="footer-site-name">
              {site.name}
            </span>
          </Link>
          <nav aria-labelledby="footer-quick-title" data-testid="footer-quick">
            <h2 id="footer-quick-title" className={heading}>
              {t("quickTitle")}
            </h2>
            <ul className="space-y-1">
              {(
                [
                  ["/shop", "shop", "footer-shop"],
                  ["/about", "about", "footer-about"],
                  ["/contact", "contact", "footer-contact"],
                ] as const
              ).map(([href, key, testId]) => (
                <li key={key}>
                  <Link href={href} className={quickLink} data-testid={testId}>
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-orange transition-transform group-hover:scale-150" />
                    <span className="underline-offset-4 decoration-brand-orange decoration-2 group-hover:underline">{t(key)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <section aria-labelledby="footer-social-title" data-testid="footer-reach">
            <h2 id="footer-social-title" className={heading}>
              {t("socialLabel")}
            </h2>
            <ul className="space-y-1" data-testid="footer-social">
              {instagram ? (
                <li>
                  <a href={instagram} rel="noopener noreferrer me" target="_blank" className={socialLink} data-testid="footer-instagram">
                    <InstagramLogo id="ig-footer" className="size-7 shrink-0" />
                    <span>{t("social.instagram")}</span>
                  </a>
                </li>
              ) : null}
              {whatsapp ? (
                <li>
                  <a href={whatsapp} rel="noopener noreferrer" target="_blank" className={socialLink} data-testid="footer-whatsapp">
                    <WhatsAppLogo className="size-7 shrink-0" />
                    <span>{t("social.whatsapp")}</span>
                  </a>
                </li>
              ) : null}
              {contact.phones.map((p) => (
                <li key={p}>
                  <a href={telHref(p)} className={socialLink} aria-label={t("callNumber", { phone: digits(displayPhone(p)) })} data-testid="footer-phone">
                    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-orange-strong text-white">
                      <Icon name="phone" className="size-4" />
                    </span>
                    <span dir="ltr">{digits(displayPhone(p))}</span>
                  </a>
                </li>
              ))}
              {address ? (
                <li className="flex items-start gap-3 py-1.5 text-sm leading-6 text-white/85" data-testid="footer-address">
                  <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-orange-strong text-white">
                    <Icon name="pin" className="size-4" />
                  </span>
                  <span className="sr-only">{t("address")}: </span>
                  <span lang={address.lang} className="whitespace-pre-line">
                    {digits(address.text)}
                  </span>
                </li>
              ) : null}
            </ul>
          </section>

          <div className="col-span-2 flex justify-center sm:col-span-1 sm:self-center" data-look="footer.trustBox">
            <div
              className="flex size-32 items-center justify-center rounded-xl border border-dashed border-white/25 bg-white/5 p-3 text-center text-xs leading-6 font-medium text-white/75"
              data-testid="footer-trust"
            >
              {t("trust")}
            </div>
          </div>
        </div>

        {site.footerNote ? (
          <p lang={site.footerNote.lang} className="mt-8 max-w-3xl text-sm leading-7 whitespace-pre-line text-white/70" data-testid="footer-note">
            {site.footerNote.text}
          </p>
        ) : null}

        <div className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-4 text-xs text-white/55 sm:flex-row sm:items-center sm:justify-between">
          {pages.length > 0 ? (
            <nav aria-label={t("pagesLabel")}>
              <ul className="flex flex-wrap gap-x-4 gap-y-1" data-testid="footer-pages">
                {pages.map((l) => (
                  <li key={l.key}>
                    <Link href={`/pages/${l.key}`} lang={l.lang} className="hover:text-white hover:underline">
                      {l.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : (
            <span />
          )}
          <p data-look="footer.rights">{t("rights", { name: site.name })}</p>
        </div>
      </div>
    </footer>
  );
}
