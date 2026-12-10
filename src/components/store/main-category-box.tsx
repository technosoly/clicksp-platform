import { CategoryIcon } from "@/components/layout/category-icon";
import { CatalogImage } from "@/components/media/catalog-image";
import { Link } from "@/lib/i18n/navigation";
import type { Rendition } from "@/modules/media/domain/image-rules";

/**
 * Studio photos for the three main categories, made from the owner's
 * originals as square WebP files at three widths in
 * public/home/categories/v1 (the folder name is a version). A category is
 * matched by words in its name or slug, the same way as its icon.
 */
const PHOTOS: { words: string[]; name: string }[] = [
  { words: ["مصرفی", "consumable"], name: "consumables" },
  { words: ["بدنه", "body"], name: "body" },
  { words: ["اکسسوری", "accessor"], name: "accessories" },
];
const WIDTHS = [480, 768, 1080] as const;
const SIZES = "(min-width: 1280px) 400px, (min-width: 768px) 31vw, (min-width: 480px) 448px, calc(100vw - 2rem)";

function photoFor(name: string, slug: string): string | undefined {
  const text = `${name} ${slug}`.toLowerCase();
  return PHOTOS.find((p) => p.words.some((w) => text.includes(w)))?.name;
}

/**
 * A home page tile for one main product category: a square picture across
 * the whole top, the category's name on one line under it and a full-width
 * button at the bottom. The picture is the one the owner uploaded for the
 * category in the admin; without one, the studio photo of that main category;
 * for any other category, its icon on a dark brand panel.
 *
 * The whole tile is one link. On hover it lifts, gains an orange ring and the
 * picture zooms slightly; the button darkens and its arrow moves forward, and
 * the button itself brightens a little more under the pointer. A tap presses
 * the tile in. Three tiles sit side by side from tablets up and stack on phones.
 */
export function MainCategoryBox({ name, href, renditions, cta }: { name: string; href: string; renditions: Rendition[]; cta: string }) {
  const slug = href.split("/").pop() ?? "";
  const photo = renditions.length > 0 ? undefined : photoFor(name, slug);
  const zoom = "size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06]";
  return (
    <li>
      <Link
        href={href}
        className="group flex h-full flex-col overflow-hidden rounded-3xl bg-brand-charcoal text-brand-offwhite shadow-[0_6px_20px_-8px_rgb(23_25_28/0.45)] ring-1 ring-brand-charcoal/10 transition duration-300 ease-out hover:-translate-y-1.5 hover:shadow-[0_22px_40px_-16px_rgb(198_90_25/0.45)] hover:ring-2 hover:ring-brand-orange focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-brand-orange active:translate-y-0 active:scale-[0.98] active:duration-100"
        data-testid="home-category-box"
      >
        <span className="relative isolate block aspect-square transform-gpu overflow-hidden bg-brand-charcoal [backface-visibility:hidden]">
          {renditions.length > 0 ? (
            <CatalogImage renditions={renditions} alt="" sizes={SIZES} width={768} className={`absolute inset-0 ${zoom}`} />
          ) : photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP files; next/image optimization isn't needed
            <img
              src={`/home/categories/v1/${photo}-768.webp`}
              srcSet={WIDTHS.map((w) => `/home/categories/v1/${photo}-${w}.webp ${w}w`).join(", ")}
              sizes={SIZES}
              width={1080}
              height={1080}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className={`absolute inset-0 ${zoom}`}
              data-testid="home-category-photo"
            />
          ) : (
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_75%_20%,color-mix(in_oklab,var(--brand-orange)_45%,transparent),transparent_55%),linear-gradient(160deg,#24272b,var(--brand-charcoal))]">
              <span className="flex size-28 items-center justify-center rounded-3xl border border-white/15 bg-white/5 text-brand-orange transition duration-500 ease-out group-hover:scale-110 group-hover:rotate-3 group-hover:border-brand-orange/60">
                <CategoryIcon name={name} slug={slug} className="size-14" />
              </span>
            </span>
          )}
          {/* Blends the picture's bottom edge into the tile's text panel; it reaches 1px past the picture and the panel overlaps it by 1px, so no seam shows while the tile moves. */}
          <span aria-hidden="true" className="absolute inset-x-0 -bottom-px z-10 h-[calc(20%+2px)] bg-gradient-to-t from-brand-charcoal from-[2px] to-transparent" />
        </span>
        <span className="relative z-10 -mt-px flex flex-1 flex-col gap-4 bg-brand-charcoal px-5 pt-4 pb-5 md:px-4 md:pb-4 lg:px-6 lg:pb-6">
          <span className="truncate text-center text-lg font-extrabold md:text-base lg:text-xl xl:text-[1.375rem]" title={name}>
            {name}
          </span>
          <span className="mt-auto inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-orange-strong px-4 text-base font-bold text-white shadow-[0_4px_12px_-4px_rgb(198_90_25/0.6)] transition duration-300 ease-out group-hover:bg-[#a54a14] group-hover:shadow-[0_8px_18px_-6px_rgb(198_90_25/0.75)] hover:brightness-110 group-active:scale-[0.97]">
            {cta}
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[1.125rem] transition-transform duration-300 ease-out rtl:-scale-x-100 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
        </span>
      </Link>
    </li>
  );
}
