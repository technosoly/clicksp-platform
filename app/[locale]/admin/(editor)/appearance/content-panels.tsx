import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/admin/action-form";
import { Field } from "@/components/admin/admin-ui";
import { Input } from "@/components/ui/input";
import { saveInfoPageAction } from "@/modules/content/api/info-page-actions";
import { LIMITS as INFO_LIMITS, type InfoPageKey } from "@/modules/content/domain/info-page";
import { infoPageForAdmin } from "@/modules/content/service/info-pages";
import type { ContentPanel } from "@/modules/appearance/domain/registry";
import type { Actor } from "@/modules/rbac/domain/actor";
import { saveContactInfoAction } from "@/modules/settings/api/contact-actions";
import { saveSiteAppearanceAction } from "@/modules/settings/api/site-actions";
import { CONTACT_LIMITS } from "@/modules/settings/domain/contact-info";
import { ANNOUNCEMENT_TONES, SITE_LIMITS, SOCIAL_NETWORKS, type SiteAppearance } from "@/modules/settings/domain/site-appearance";
import { contactInfoForAdmin } from "@/modules/settings/service/contact-info";
import { siteAppearanceForAdmin } from "@/modules/settings/service/site-appearance";

/**
 * The editor's "content" forms: things a page shows that are data rather
 * than style (site name, announcement bar, footer note and social links,
 * contact details, information page text). Each form saves and goes live at
 * once through its own service, which authorizes it (appearance.edit).
 */

const area = "w-full rounded-lg border border-input bg-background p-2.5 text-sm leading-7";
const select = "h-10 w-full rounded-lg border border-input bg-background px-2 text-sm";

function Group({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <legend className="text-sm font-semibold">{title}</legend>
      {help ? <p className="text-xs leading-6 text-muted-foreground">{help}</p> : null}
      {children}
    </fieldset>
  );
}

type Pair = "name" | "tagline" | "seoTitle" | "seoDescription" | "footerNote";

async function sitePair(s: SiteAppearance, field: Pair, multiline = false) {
  const t = await getTranslations("AdminSite");
  return (["fa", "en"] as const).map((lang) => {
    const id = `look-site-${field}-${lang}`;
    const props = { id, name: `${field}${lang === "fa" ? "Fa" : "En"}`, dir: lang === "fa" ? "rtl" : "ltr", maxLength: SITE_LIMITS[field], defaultValue: s[field][lang], "data-testid": id } as const;
    return (
      <Field key={lang} label={`${t(`fields.${field}`)} (${t(lang === "fa" ? "persian" : "english")})`} htmlFor={id}>
        {multiline ? <textarea {...props} rows={3} className={area} /> : <Input {...props} />}
      </Field>
    );
  });
}

async function SitePanel({ s }: { s: SiteAppearance }) {
  const t = await getTranslations("AdminSite");
  return (
    <ActionForm action={saveSiteAppearanceAction} submitLabel={t("save")} testId="look-site-form" namespace="AdminSite">
      <Group title={t("identityTitle")} help={t("identityHelp")}>
        {await sitePair(s, "name")}
        {await sitePair(s, "tagline")}
      </Group>
      <Group title={t("seoTitle")} help={t("seoHelp")}>
        {await sitePair(s, "seoTitle")}
        {await sitePair(s, "seoDescription", true)}
      </Group>
    </ActionForm>
  );
}

async function AnnouncementPanel({ s }: { s: SiteAppearance }) {
  const t = await getTranslations("AdminSite");
  return (
    <ActionForm action={saveSiteAppearanceAction} submitLabel={t("save")} testId="look-announcement-form" namespace="AdminSite">
      <input type="hidden" name="announcementForm" value="1" />
      <Group title={t("announcementTitle")} help={t("announcementHelp")}>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="announcementEnabled" defaultChecked={s.announcement.enabled} className="size-4 accent-brand-orange-strong" data-testid="look-announcement-enabled" /> {t("fields.announcementEnabled")}
        </label>
        <Field label={`${t("fields.announcement")} (${t("persian")})`} htmlFor="look-announcement-fa">
          <Input id="look-announcement-fa" name="announcementFa" dir="rtl" maxLength={SITE_LIMITS.announcement} defaultValue={s.announcement.text.fa} data-testid="look-announcement-fa" />
        </Field>
        <Field label={`${t("fields.announcement")} (${t("english")})`} htmlFor="look-announcement-en">
          <Input id="look-announcement-en" name="announcementEn" dir="ltr" maxLength={SITE_LIMITS.announcement} defaultValue={s.announcement.text.en} />
        </Field>
        <Field label={t("fields.announcementHref")} htmlFor="look-announcement-href" hint={t("fields.hrefHint")}>
          <Input id="look-announcement-href" name="announcementHref" dir="ltr" maxLength={SITE_LIMITS.url} defaultValue={s.announcement.href} />
        </Field>
        <Field label={t("fields.tone")} htmlFor="look-announcement-tone">
          <select id="look-announcement-tone" name="announcementTone" defaultValue={s.announcement.tone} className={select}>
            {ANNOUNCEMENT_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {t(`tones.${tone}`)}
              </option>
            ))}
          </select>
        </Field>
      </Group>
    </ActionForm>
  );
}

async function FooterPanel({ s }: { s: SiteAppearance }) {
  const t = await getTranslations("AdminSite");
  return (
    <ActionForm action={saveSiteAppearanceAction} submitLabel={t("save")} testId="look-footer-form" namespace="AdminSite">
      <Group title={t("footerTitle")} help={t("footerHelp")}>
        {await sitePair(s, "footerNote", true)}
      </Group>
      <Group title={t("socialTitle")} help={t("socialHelp")}>
        {SOCIAL_NETWORKS.map((n) => (
          <Field key={n} label={t(`social.${n}`)} htmlFor={`look-social-${n}`}>
            <Input id={`look-social-${n}`} name={`social.${n}`} type="url" dir="ltr" maxLength={SITE_LIMITS.url} defaultValue={s.social[n]} placeholder={t(`socialExample.${n}`)} data-testid={`look-social-${n}`} />
          </Field>
        ))}
      </Group>
    </ActionForm>
  );
}

async function ContactPanel({ actor }: { actor: Actor }) {
  const [c, t] = await Promise.all([contactInfoForAdmin(actor), getTranslations("AdminContact")]);
  return (
    <ActionForm action={saveContactInfoAction} submitLabel={t("save")} testId="look-contact-form" namespace="AdminContact">
      <Group title={t("detailsTitle")}>
        <Field label={t("fields.addressFa")} htmlFor="look-contact-address-fa">
          <textarea id="look-contact-address-fa" name="addressFa" dir="rtl" rows={3} maxLength={CONTACT_LIMITS.address} defaultValue={c.address.fa} className={area} />
        </Field>
        <Field label={t("fields.addressEn")} htmlFor="look-contact-address-en" hint={t("fields.enHint")}>
          <textarea id="look-contact-address-en" name="addressEn" dir="ltr" rows={3} maxLength={CONTACT_LIMITS.address} defaultValue={c.address.en} className={area} />
        </Field>
        {[0, 1, 2].map((i) => (
          <Field key={i} label={t("fields.phone", { number: i + 1 })} htmlFor={`look-contact-phone-${i + 1}`}>
            <Input id={`look-contact-phone-${i + 1}`} name={`phone${i + 1}`} type="tel" dir="ltr" inputMode="tel" maxLength={CONTACT_LIMITS.phone} defaultValue={c.phones[i] ?? ""} />
          </Field>
        ))}
        <Field label={t("fields.email")} htmlFor="look-contact-email">
          <Input id="look-contact-email" name="email" type="email" dir="ltr" maxLength={CONTACT_LIMITS.email} defaultValue={c.email} />
        </Field>
        <Field label={t("fields.whatsapp")} htmlFor="look-contact-whatsapp" hint={t("fields.whatsappHint")}>
          <Input id="look-contact-whatsapp" name="whatsapp" type="tel" dir="ltr" inputMode="tel" maxLength={CONTACT_LIMITS.phone} defaultValue={c.whatsapp} />
        </Field>
        <Field label={t("fields.instagram")} htmlFor="look-contact-instagram" hint={t("fields.instagramHint")}>
          <Input id="look-contact-instagram" name="instagram" dir="ltr" maxLength={60} defaultValue={c.instagram} />
        </Field>
        <Field label={t("fields.hoursFa")} htmlFor="look-contact-hours-fa" hint={t("fields.hoursHint")}>
          <textarea id="look-contact-hours-fa" name="hoursFa" dir="rtl" rows={3} maxLength={CONTACT_LIMITS.hours} defaultValue={c.hours.fa} className={area} />
        </Field>
        <Field label={t("fields.hoursEn")} htmlFor="look-contact-hours-en">
          <textarea id="look-contact-hours-en" name="hoursEn" dir="ltr" rows={3} maxLength={CONTACT_LIMITS.hours} defaultValue={c.hours.en} className={area} />
        </Field>
      </Group>
      <Group title={t("mapsTitle")} help={t("mapsHelp")}>
        <Field label={t("fields.google")} htmlFor="look-contact-google" hint={t("fields.googleHint")}>
          <Input id="look-contact-google" name="google" type="url" dir="ltr" maxLength={CONTACT_LIMITS.url} defaultValue={c.maps.google} />
        </Field>
        <Field label={t("fields.neshan")} htmlFor="look-contact-neshan">
          <Input id="look-contact-neshan" name="neshan" type="url" dir="ltr" maxLength={CONTACT_LIMITS.url} defaultValue={c.maps.neshan} />
        </Field>
        <Field label={t("fields.balad")} htmlFor="look-contact-balad">
          <Input id="look-contact-balad" name="balad" type="url" dir="ltr" maxLength={CONTACT_LIMITS.url} defaultValue={c.maps.balad} />
        </Field>
        <Field label={t("fields.googleEmbed")} htmlFor="look-contact-google-embed" hint={t("fields.googleEmbedHint")}>
          <textarea id="look-contact-google-embed" name="googleEmbed" dir="ltr" rows={3} maxLength={CONTACT_LIMITS.url + 200} defaultValue={c.maps.googleEmbed} className={`${area} font-mono text-xs`} />
        </Field>
      </Group>
    </ActionForm>
  );
}

/** One information page's text, in the plain format the storefront turns into headings, paragraphs and lists. */
async function InfoPageForm({ actor, pageKey }: { actor: Actor; pageKey: InfoPageKey }) {
  const [page, t] = await Promise.all([infoPageForAdmin(actor, pageKey), getTranslations("AdminAppearance.info")]);
  if (!page) return null;
  const id = (f: string) => `look-info-${pageKey}-${f}`;
  return (
    <ActionForm action={saveInfoPageAction} submitLabel={t("publish")} testId={id("form")} namespace="AdminAppearance.info">
      <input type="hidden" name="key" value={pageKey} />
      <Group title={t(`keys.${pageKey}`)} help={t("formatHelp")}>
        <Field label={t("fields.faTitle")} htmlFor={id("fa-title")}>
          <Input id={id("fa-title")} name="faTitle" maxLength={INFO_LIMITS.title} defaultValue={page.faTitle} />
        </Field>
        <Field label={t("fields.faBody")} htmlFor={id("fa-body")}>
          <textarea id={id("fa-body")} name="faBody" dir="rtl" maxLength={INFO_LIMITS.body} rows={10} defaultValue={page.faBody} className={area} />
        </Field>
        <Field label={t("fields.enTitle")} htmlFor={id("en-title")} hint={t("fields.enHint")}>
          <Input id={id("en-title")} name="enTitle" dir="ltr" maxLength={INFO_LIMITS.title} defaultValue={page.enTitle} />
        </Field>
        <Field label={t("fields.enBody")} htmlFor={id("en-body")}>
          <textarea id={id("en-body")} name="enBody" dir="ltr" maxLength={INFO_LIMITS.body} rows={6} defaultValue={page.enBody} className={area} />
        </Field>
      </Group>
    </ActionForm>
  );
}

/** Every content form, by panel name; the editor shows the ones the selected page lists. */
export async function contentPanels(actor: Actor): Promise<Record<ContentPanel, ReactNode>> {
  const s = await siteAppearanceForAdmin(actor);
  return {
    site: <SitePanel s={s} />,
    announcement: <AnnouncementPanel s={s} />,
    footer: <FooterPanel s={s} />,
    contact: (
      <div className="space-y-6">
        <ContactPanel actor={actor} />
        <InfoPageForm actor={actor} pageKey="contact" />
      </div>
    ),
    about: <InfoPageForm actor={actor} pageKey="about" />,
    infoPages: (
      <div className="space-y-6">
        {(["shipping", "returns", "terms", "privacy"] as const).map((k) => (
          <InfoPageForm key={k} actor={actor} pageKey={k} />
        ))}
      </div>
    ),
  };
}
