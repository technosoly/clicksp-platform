import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { ScrollHeroPlayer } from "./scroll-hero-player";
import { SCROLL_HERO } from "./scroll-hero-frames";

const { base, desktop, mobile, desktopMedia } = SCROLL_HERO;
const frame = (set: "d" | "m", n: number) => `${base}/${set}/${String(n).padStart(3, "0")}.webp`;

/**
 * The home page header: a short video of three scooters coming apart, played
 * by scrolling. The stage stays pinned while the visitor scrolls through the
 * section and a canvas draws the still frame for that scroll position. Text
 * comes in two steps (shop, then choose your motorcycle).
 *
 * First paint is a single picture (the first frame, about 35 KB on phones and
 * 70 KB on desktop). The other frames load only after the page has loaded,
 * never with Save-Data, and never when the visitor prefers reduced motion:
 * then the section is a normal, unpinned block showing the last frame.
 * No third-party script: native scroll plus requestAnimationFrame.
 */
export async function ScrollHero() {
  const t = await getTranslations("Home.scrollHero");
  return (
    <section className="scroll-hero" data-scroll-hero data-phase="a" aria-label={t("label")} data-testid="scroll-hero">
      <div className="scroll-hero-stage">
        <div className="scroll-hero-marquee" aria-hidden>
          <span>{t("marquee")}</span>
        </div>

        <div className="scroll-hero-media">
          <picture>
            <source media={`(prefers-reduced-motion: reduce) and ${desktopMedia}`} srcSet={frame("d", desktop.count)} width={desktop.width} height={desktop.height} />
            <source media="(prefers-reduced-motion: reduce)" srcSet={frame("m", mobile.count)} width={mobile.width} height={mobile.height} />
            <source media={desktopMedia} srcSet={frame("d", 1)} width={desktop.width} height={desktop.height} />
            <img
              src={frame("m", 1)}
              width={mobile.width}
              height={mobile.height}
              alt={t("imageAlt")}
              fetchPriority="high"
              decoding="async"
              className="scroll-hero-poster"
              data-testid="scroll-hero-poster"
            />
          </picture>
          <ScrollHeroPlayer />
        </div>

        <div className="scroll-hero-copy">
          <div className="scroll-hero-step" data-step="a">
            <p className="scroll-hero-eyebrow">{t("eyebrow")}</p>
            <p className="scroll-hero-title">{t("title")}</p>
            <p className="scroll-hero-body">{t("body")}</p>
            <Link href="/shop" className="scroll-hero-cta" data-testid="scroll-hero-cta">
              {t("cta")}
            </Link>
          </div>
          <div className="scroll-hero-step" data-step="b">
            <p className="scroll-hero-eyebrow">{t("eyebrowParts")}</p>
            <p className="scroll-hero-title">{t("titleParts")}</p>
            <p className="scroll-hero-body">{t("bodyParts")}</p>
            <Link href="/motorcycles" className="scroll-hero-cta" data-testid="scroll-hero-cta-parts">
              {t("ctaParts")}
            </Link>
          </div>
        </div>

        <p className="scroll-hero-hint" aria-hidden>
          {t("scroll")}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </p>
      </div>
    </section>
  );
}
