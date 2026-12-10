import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import { BackToTop } from "./back-to-top";
import { BrandTileList } from "./brand-tile-list";

/**
 * The brands the store carries, as six logo tiles at the end of the home
 * page, just above the footer, followed by a "back to top" button. There is
 * no visible heading: the list is named for screen readers only. The logos are
 * trimmed, transparent WebP files in public/brand/partners (at most 480px
 * wide, 2x their shown size).
 *
 * The band is dark, cut at top and bottom by shallow arcs that bow outwards,
 * each traced by an orange glow line (`BandEdge`): the page colour above, the
 * footer's charcoal below. The tiles are
 * light, slightly see-through glass (the logos have dark lettering), and light
 * up with an orange glow on hover, on touch, and on phones while their row
 * crosses the middle of the screen (styles: `.brand-band`, `.brand-tile` in
 * app/globals.css).
 *
 * The owner fixed the order left to right (Honda, Yamaha, SYM, GP Kompozit,
 * Michelin, YSS), so the grid is laid out left to right on the Persian page
 * too: three rows of two on phones, two rows of three from 640px. `width` is
 * each logo's share of its tile's width, chosen so that wide wordmarks and
 * compact emblems look equally large. `from` is where each tile comes in from
 * when the list scrolls into view (each from its own side, one after another;
 * see `BrandTileList`).
 */
const BRANDS = [
  { key: "honda", name: "Honda", w: 299, h: 240, width: "w-[46%]", from: "-48px -24px" },
  { key: "yamaha", name: "Yamaha", w: 480, h: 104, width: "w-[82%]", from: "0 -40px" },
  { key: "sym", name: "SYM", w: 235, h: 240, width: "w-[41%]", from: "48px -24px" },
  { key: "gp-kompozit", name: "GP Kompozit", w: 480, h: 164, width: "w-[70%]", from: "-48px 24px" },
  { key: "michelin", name: "Michelin", w: 480, h: 211, width: "w-[62%]", from: "0 40px" },
  { key: "yss", name: "YSS", w: 480, h: 177, width: "w-[67%]", from: "48px 24px" },
] as const;

export async function BrandLogos() {
  const t = await getTranslations("Home");
  return (
    <section aria-label={t("brandsLabel")} className="brand-band" data-look="home.brands">
      <BandEdge side="top" />
      <BrandTileList className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 sm:grid-cols-3 sm:gap-4 lg:gap-5">
        {BRANDS.map((b, i) => (
          <li
            key={b.key}
            style={{ "--tile-from": b.from, "--tile-delay": `${i * 90}ms` } as CSSProperties}
            className="brand-tile group flex aspect-[3/2] items-center justify-center rounded-2xl sm:aspect-[16/9] sm:rounded-3xl"
            data-testid="home-brand"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static WebP, no optimiser round trip needed */}
            <img
              src={`/brand/partners/${b.key}.webp`}
              alt={b.name}
              width={b.w}
              height={b.h}
              loading="lazy"
              decoding="async"
              className={`brand-tile-logo ${b.width} relative h-auto select-none`}
              draggable={false}
            />
          </li>
        ))}
      </BrandTileList>
      <div className="flex justify-center px-4 pt-9 pb-12 sm:pt-12 sm:pb-18">
        <BackToTop label={t("backToTop")} />
      </div>
      <BandEdge side="bottom" />
    </section>
  );
}

/**
 * One edge of the band: the colour outside it (the page above, the footer's
 * charcoal below) fills the space beyond a shallow arc that bows away from the
 * band, and an orange line, brightest in the middle and fading to nothing at
 * both sides, traces the arc. Symmetric, so it needs no mirroring on the
 * Persian page.
 */
function BandEdge({ side }: { side: "top" | "bottom" }) {
  const top = side === "top";
  const arc = top ? "M0 48 Q720 0 1440 48" : "M0 0 Q720 48 1440 0";
  const outside = top ? `${arc} V0 H0 Z` : `${arc} V48 H0 Z`;
  const id = `brand-band-edge-${side}`;
  return (
    <div aria-hidden="true" className="brand-band-edge" data-side={side} data-testid={`home-brands-edge-${side}`}>
      <svg viewBox="0 0 1440 48" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1440" y2="0">
            <stop offset="0" stopColor="var(--brand-orange)" stopOpacity="0" />
            <stop offset="0.3" stopColor="var(--brand-orange)" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="var(--brand-orange)" stopOpacity="1" />
            <stop offset="0.7" stopColor="var(--brand-orange)" stopOpacity="0.55" />
            <stop offset="1" stopColor="var(--brand-orange)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={outside} fill={top ? "var(--background)" : "var(--brand-charcoal)"} />
        <path d={arc} fill="none" stroke={`url(#${id})`} strokeWidth="8" strokeOpacity="0.25" vectorEffect="non-scaling-stroke" />
        <path d={arc} fill="none" stroke={`url(#${id})`} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
