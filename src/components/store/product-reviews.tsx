import { getTranslations } from "next-intl/server";
type ShopLocale = "fa" | "en";
import { formatDate } from "@/lib/i18n/dates";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import type { ProductReviewsView, ReviewFormView } from "@/modules/reviews/service/reviews";
import { ReviewForm } from "./review-form";
import { ReviewRowControls } from "./review-row-controls";
import { Stars } from "./stars";

/** The average in the locale's digits with one decimal: ۴٫۵ or 4.5. */
export const formatAverage = (value: number, locale: string) =>
  new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

/** The product's rating beside its title: stars, average and count, linking to the reviews. */
export async function RatingSummary({ view, locale }: { view: Pick<ProductReviewsView, "count" | "average">; locale: ShopLocale }) {
  const t = await getTranslations("Reviews");
  if (view.count === 0) return null;
  return (
    <a href="#reviews" className="inline-flex items-center gap-2 text-sm hover:text-brand-orange-strong" data-testid="product-rating">
      <Stars value={view.average} size="sm" label={t("averageLabel", { average: formatAverage(view.average, locale) })} />
      <span className="font-semibold tabular-nums">{formatAverage(view.average, locale)}</span>
      <span className="text-muted-foreground">{t("count", { count: view.count, n: formatCount(view.count, locale) })}</span>
    </a>
  );
}

/**
 * Reviews under the product: the approved rating, the approved comments as
 * chat bubbles in one row that scrolls sideways (right to left in Persian,
 * left to right in English, so the page doesn't grow), and the review form,
 * folded until opened.
 */
export async function ProductReviews({
  productId,
  productSlug,
  view,
  form,
  locale,
}: {
  productId: string;
  productSlug: string;
  view: ProductReviewsView;
  form: ReviewFormView;
  locale: ShopLocale;
}) {
  const t = await getTranslations("Reviews");
  const rowId = "product-reviews-row";
  const own = form.state === "ready" ? form.own : null;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-24 space-y-4 rounded-3xl border bg-card/60 p-4 sm:p-6" data-look="product.reviews" data-testid="product-reviews">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="reviews-title" className="text-xl font-extrabold">
            {t("title")}
          </h2>
          {view.count > 0 ? (
            <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="reviews-average">
              <span className="text-2xl leading-none font-extrabold tabular-nums">{formatAverage(view.average, locale)}</span>
              <Stars value={view.average} label={t("averageLabel", { average: formatAverage(view.average, locale) })} />
              <span className="text-muted-foreground">{t("count", { count: view.count, n: formatCount(view.count, locale) })}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t("none")}</p>
          )}
        </div>
        {view.reviews.length > 1 ? <ReviewRowControls targetId={rowId} /> : null}
      </div>

      {view.reviews.length > 0 ? (
        <ul
          id={rowId}
          className="-mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pt-1 pb-3 [scrollbar-width:thin] sm:-mx-6 sm:scroll-px-6 sm:px-6"
          aria-label={t("listLabel")}
          data-testid="reviews-row"
        >
          {view.reviews.map((r) => (
            <li key={r.id} className="flex w-[min(20rem,82vw)] shrink-0 snap-start items-start gap-2" data-testid="review-bubble">
              <span aria-hidden="true" className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-orange/15 text-sm font-bold text-brand-orange-strong">
                {Array.from(r.author)[0] ?? "?"}
              </span>
              <article className="relative min-w-0 flex-1 rounded-2xl rounded-ss-sm border bg-background px-4 py-3 shadow-sm">
                <header className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{r.author}</span>
                  <Stars value={r.rating} size="sm" label={t("ratingLabel", { rating: formatCount(r.rating, locale) })} />
                </header>
                <p className="mt-2 max-h-48 overflow-y-auto text-sm leading-7 break-words whitespace-pre-line" dir="auto">
                  {r.body}
                </p>
                <footer className="mt-2 text-end text-[11px] text-muted-foreground">
                  <time dateTime={r.createdAt.toISOString()}>{formatDate(r.createdAt, locale, { dateStyle: "medium" })}</time>
                </footer>
              </article>
            </li>
          ))}
        </ul>
      ) : view.count === 0 ? (
        <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground" data-testid="reviews-empty">
          {t("beFirst")}
        </p>
      ) : null}

      <details className="group rounded-2xl border bg-background" data-testid="review-form-box">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold">
          <span className="flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 text-brand-orange-strong" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            </svg>
            {own ? t("editYours") : t("write")}
          </span>
          <span aria-hidden="true" className="transition-transform group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="border-t px-4 py-4">
          {form.state === "signed_out" ? (
            <p className="text-sm">
              {t("signInFirst")}{" "}
              <Link href={`/login?next=${encodeURIComponent(`/p/${productSlug}`)}`} className="font-semibold text-brand-orange-strong underline" data-testid="review-sign-in">
                {t("signIn")}
              </Link>
            </p>
          ) : form.state === "incomplete_profile" ? (
            <p className="text-sm">
              {t("completeProfile")}{" "}
              <Link href="/account" className="font-semibold text-brand-orange-strong underline" data-testid="review-complete-profile">
                {t("openAccount")}
              </Link>
            </p>
          ) : (
            <div className="space-y-4">
              {own ? (
                <p className="rounded-xl bg-muted px-3 py-2 text-sm" data-testid="review-own-status">
                  {t(`ownStatus.${own.status}`)}
                </p>
              ) : null}
              <ReviewForm productId={productId} initial={own ? { rating: own.rating, body: own.body } : null} />
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
