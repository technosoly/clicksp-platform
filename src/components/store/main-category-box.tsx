import { CategoryIcon } from "@/components/layout/category-icon";
import { CatalogImage } from "@/components/media/catalog-image";
import { Link } from "@/lib/i18n/navigation";
import type { Rendition } from "@/modules/media/domain/image-rules";

/**
 * A large home page box for one main product category. The category's
 * picture (uploaded in the admin) fills the box; until there is one, a dark
 * brand panel with the category's icon stands in. On hover the box lifts, the
 * picture zooms slightly and the button turns orange; a tap presses it in.
 * Three boxes sit side by side on wide screens and stack on phones.
 */
export function MainCategoryBox({ name, href, renditions, cta }: { name: string; href: string; renditions: Rendition[]; cta: string }) {
  const slug = href.split("/").pop() ?? "";
  return (
    <li>
      <Link
        href={href}
        className="group relative flex aspect-[16/10] flex-col justify-end overflow-hidden rounded-3xl bg-brand-charcoal text-brand-offwhite shadow-md ring-1 ring-brand-charcoal/10 transition duration-300 ease-out hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-brand-orange/20 hover:ring-2 hover:ring-brand-orange focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-orange active:translate-y-0 active:scale-[0.98] md:aspect-[4/5] lg:aspect-[4/4.4]"
        data-testid="home-category-box"
      >
        {renditions.length > 0 ? (
          <CatalogImage
            renditions={renditions}
            alt=""
            sizes="(min-width: 768px) 33vw, 100vw"
            width={640}
            className="absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,color-mix(in_oklab,var(--brand-orange)_45%,transparent),transparent_55%),linear-gradient(160deg,#24272b,var(--brand-charcoal))]">
            <span className="absolute inset-x-0 top-[18%] flex justify-center">
              <span className="flex size-24 items-center justify-center rounded-3xl border border-white/15 bg-white/5 text-brand-orange transition duration-500 ease-out group-hover:scale-110 group-hover:rotate-3 group-hover:border-brand-orange/60 md:size-28">
                <CategoryIcon name={name} slug={slug} className="size-12 md:size-14" />
              </span>
            </span>
          </span>
        )}
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-brand-charcoal/90 via-brand-charcoal/20 to-transparent" />
        <span className="relative flex items-end justify-between gap-3 p-5">
          <span className="text-xl font-extrabold md:text-2xl">{name}</span>
          <span className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-4 text-sm font-semibold backdrop-blur-sm transition duration-300 group-hover:bg-brand-orange-strong group-hover:text-white">
            {cta}
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 transition-transform duration-300 rtl:-scale-x-100 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
        </span>
      </Link>
    </li>
  );
}
