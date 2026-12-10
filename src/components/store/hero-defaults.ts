import type { HeroSlide } from "./hero-slider";

/**
 * The home slider's built-in slides, both photos with a short line of text
 * beside the subject and no link: a rider on a night highway, then a
 * shopping cart full of motorcycle parts. Text comes from the
 * Home.slider.defaults messages.
 */
export const DEFAULT_HERO_SLIDES = [
  { key: "ride", photo: "ride" },
  { key: "cart", photo: "cart" },
] as const;

type Key = (typeof DEFAULT_HERO_SLIDES)[number]["key"];
type Translate = (key: `${Key}.${"title" | "subtitle" | "imageAlt"}`) => string;

export function defaultHeroSlides(t: Translate, locale: "fa" | "en"): HeroSlide[] {
  return DEFAULT_HERO_SLIDES.map(
    (d): HeroSlide => ({
      kind: "photo",
      id: `default-${d.key}`,
      photo: d.photo,
      lang: locale,
      title: t(`${d.key}.title`),
      subtitle: t(`${d.key}.subtitle`),
      imageAlt: t(`${d.key}.imageAlt`),
    }),
  );
}
