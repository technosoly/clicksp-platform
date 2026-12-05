"use server";

import { runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import { SOCIAL_NETWORKS, type SiteAppearance, type SiteInput, type SocialNetwork } from "../domain/site-appearance";
import { saveSiteAppearance, siteAppearanceForAdmin } from "../service/site-appearance";

/** The stored settings as form input, so a form that edits one part keeps the others as they are. */
function asInput(s: SiteAppearance): SiteInput {
  return {
    nameFa: s.name.fa,
    nameEn: s.name.en,
    taglineFa: s.tagline.fa,
    taglineEn: s.tagline.en,
    seoTitleFa: s.seoTitle.fa,
    seoTitleEn: s.seoTitle.en,
    seoDescriptionFa: s.seoDescription.fa,
    seoDescriptionEn: s.seoDescription.en,
    footerNoteFa: s.footerNote.fa,
    footerNoteEn: s.footerNote.en,
    social: { ...s.social },
    announcementEnabled: s.announcement.enabled,
    announcementFa: s.announcement.text.fa,
    announcementEn: s.announcement.text.en,
    announcementHref: s.announcement.href,
    announcementTone: s.announcement.tone,
  };
}

/**
 * Server Action for the site's name, wording, announcement bar, footer note
 * and social links. The page appearance editor shows these in separate
 * forms (site, header, footer); each sends only its own fields and the rest
 * keep their stored values. The service authorizes every call.
 */
export async function saveSiteAppearanceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const input = asInput(await siteAppearanceForAdmin(actor));
    for (const key of Object.keys(input) as (keyof SiteInput)[]) {
      if (key === "social" || key === "announcementEnabled") continue;
      if (form.has(key)) (input as Record<string, unknown>)[key] = text(form, key);
    }
    // A checkbox sends nothing when unticked, so the announcement form marks itself.
    if (form.has("announcementForm")) input.announcementEnabled = form.get("announcementEnabled") === "on";
    for (const n of SOCIAL_NETWORKS) if (form.has(`social.${n}`)) input.social[n as SocialNetwork] = text(form, `social.${n}`);
    const result = await saveSiteAppearance(actor, input);
    if (result.status === "ok") return { ok: true, message: "saved" };
    return { error: result.field };
  });
}
