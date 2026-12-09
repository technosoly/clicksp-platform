import type { HeroSlide } from "./hero-slider";

/**
 * The home slider's built-in slides. The first is a photo (a rider on a night
 * highway) with a short line of text beside the motorcycle and no link; the
 * others are drawn in the brand colours. Their wording and look are edited in
 * the page appearance editor. Text comes from the Home.slider.defaults
 * messages; links go to store pages that always exist.
 */
export const DEFAULT_HERO_SLIDES = [
  { key: "ride", kind: "photo", photo: "ride" },
  { key: "parts", kind: "brand", tone: "orange", path: "/search" },
  { key: "fitment", kind: "brand", tone: "light", path: "/motorcycles" },
  { key: "guides", kind: "brand", tone: "charcoal", path: "/shop" },
] as const;

type Defaults = (typeof DEFAULT_HERO_SLIDES)[number];
type PhotoKey = Extract<Defaults, { kind: "photo" }>["key"];
type BrandKey = Extract<Defaults, { kind: "brand" }>["key"];
type Translate = (key: `${PhotoKey}.${"title" | "subtitle" | "imageAlt"}` | `${BrandKey}.${"eyebrow" | "title" | "subtitle" | "cta"}`) => string;

export function defaultHeroSlides(t: Translate, locale: "fa" | "en"): HeroSlide[] {
  return DEFAULT_HERO_SLIDES.map((d): HeroSlide => {
    if (d.kind === "photo") {
      return {
        kind: "photo",
        id: `default-${d.key}`,
        photo: d.photo,
        lang: locale,
        title: t(`${d.key}.title`),
        subtitle: t(`${d.key}.subtitle`),
        imageAlt: t(`${d.key}.imageAlt`),
        ctaLabel: null,
        href: null,
      };
    }
    return {
      kind: "brand",
      id: `default-${d.key}`,
      tone: d.tone,
      lang: locale,
      eyebrow: t(`${d.key}.eyebrow`),
      title: t(`${d.key}.title`),
      subtitle: t(`${d.key}.subtitle`),
      ctaLabel: t(`${d.key}.cta`),
      href: { kind: "internal", path: d.path },
    };
  });
}
