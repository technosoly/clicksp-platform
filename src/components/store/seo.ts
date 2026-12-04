import type { Metadata } from "next";

/**
 * The share picture (the Clicksp logo on white, 1200 x 630) for pages that have
 * no picture of their own. Next.js replaces a parent's openGraph as a whole, so
 * every openGraph block lists it again.
 */
export const SITE_OG_IMAGE = { url: "/brand/og-image.jpg", width: 1200, height: 630 };

/** Canonical URL in this locale and hreflang links for the locales that have a slug. */
export function alternatesFor(locale: "fa" | "en", prefix: string, slugs: Partial<Record<"fa" | "en", string>>): Metadata["alternates"] {
  const own = slugs[locale] ?? slugs.fa;
  const languages: Record<string, string> = {};
  for (const l of ["fa", "en"] as const) {
    const s = slugs[l] ?? slugs.fa;
    if (s) languages[l] = `/${l}/${prefix}/${encodeURIComponent(s)}`;
  }
  if (languages.fa) languages["x-default"] = languages.fa;
  return { canonical: own ? `/${locale}/${prefix}/${encodeURIComponent(own)}` : undefined, languages };
}
