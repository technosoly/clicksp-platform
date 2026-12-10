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
 * The band is dark: it fades in from the page background at its top and ends
 * in the footer's charcoal, so there is no seam on either side. The tiles are
 * light, slightly see-through glass (the logos have dark lettering), and light
 * up with an orange glow on hover, on touch, and on phones while their row
 * crosses the middle of the screen (styles: `.brand-band`, `.brand-tile` in
 * app/globals.css).
 *
 * The owner fixed the order left to right (Honda, Yamaha, SYM, GP Kompozit,
 * Michelin, YSS), so the grid is laid out left to right on the Persian page
 * too: three rows of two on phones, two rows of three from 640px. `width` is
 * each logo's share of its tile's width, chosen so that wide wordmarks and
 * compact emblems look equally large.
 */
const BRANDS = [
  { key: "honda", name: "Honda", w: 299, h: 240, width: "w-[46%]" },
  { key: "yamaha", name: "Yamaha", w: 480, h: 104, width: "w-[82%]" },
  { key: "sym", name: "SYM", w: 235, h: 240, width: "w-[41%]" },
  { key: "gp-kompozit", name: "GP Kompozit", w: 480, h: 164, width: "w-[70%]" },
  { key: "michelin", name: "Michelin", w: 480, h: 211, width: "w-[62%]" },
  { key: "yss", name: "YSS", w: 480, h: 177, width: "w-[67%]" },
] as const;

export async function BrandLogos() {
  const t = await getTranslations("Home");
  return (
    <section aria-label={t("brandsLabel")} className="brand-band" data-look="home.brands">
      <BrandTileList className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 sm:grid-cols-3 sm:gap-4 lg:gap-5">
        {BRANDS.map((b) => (
          <li
            key={b.key}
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
      <div className="flex justify-center px-4 pt-9 pb-10 sm:pt-12 sm:pb-14">
        <BackToTop label={t("backToTop")} />
      </div>
    </section>
  );
}
