import { getTranslations } from "next-intl/server";

/**
 * The brands the store carries, as six logo tiles at the end of the home
 * page, just above the footer. There is no visible heading: the list is
 * named for screen readers only. The logos are trimmed, transparent WebP
 * files in public/brand/partners (at most 480px wide, 2x their shown size).
 *
 * The owner fixed the order left to right (Honda, Yamaha, SYM / GP
 * Kompozit, Michelin, YSS), so the grid is laid out left to right on the
 * Persian page too. `width` is each logo's share of its tile's width,
 * chosen so that wide wordmarks and compact emblems look equally large.
 */
const BRANDS = [
  { key: "honda", name: "Honda", w: 299, h: 240, width: "w-[46%]" },
  { key: "yamaha", name: "Yamaha", w: 480, h: 104, width: "w-[82%]" },
  { key: "sym", name: "SYM", w: 235, h: 240, width: "w-[41%]" },
  { key: "gp-kompozit", name: "GP Kompozit", w: 480, h: 153, width: "w-[71%]" },
  { key: "michelin", name: "Michelin", w: 480, h: 211, width: "w-[62%]" },
  { key: "yss", name: "YSS", w: 480, h: 177, width: "w-[67%]" },
] as const;

export async function BrandLogos() {
  const t = await getTranslations("Home");
  return (
    <section aria-label={t("brandsLabel")} className="bg-brand-silver/70" data-look="home.brands">
      <ul dir="ltr" className="mx-auto grid max-w-6xl grid-cols-3 gap-2.5 px-4 py-8 sm:gap-4 sm:py-12 lg:gap-5" data-testid="home-brands">
        {BRANDS.map((b) => (
          <li
            key={b.key}
            className="group flex aspect-[3/2] sm:aspect-[16/9] items-center justify-center rounded-2xl bg-white shadow-[0_1px_2px_rgb(23_25_28/0.06),0_4px_12px_-6px_rgb(23_25_28/0.12)] ring-1 ring-brand-charcoal/8 transition duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_2px_4px_rgb(23_25_28/0.06),0_16px_32px_-12px_color-mix(in_oklab,var(--brand-orange)_45%,transparent)] hover:ring-2 hover:ring-brand-orange motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:rounded-3xl"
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
              className={`${b.width} h-auto select-none transition-transform duration-300 ease-out group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
              draggable={false}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
