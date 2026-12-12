import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge, Card, PageHeader } from "@/components/admin/admin-ui";
import { InlineAction } from "@/components/admin/inline-action";
import { Pagination } from "@/components/store/pagination";
import { Stars } from "@/components/store/stars";
import { isLocale } from "@/lib/i18n/config";
import { formatDate } from "@/lib/i18n/dates";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { adminPage } from "@/modules/identity/api/admin-page";
import { decideReviewAction, deleteReviewAction } from "@/modules/reviews/api/review-actions";
import type { ReviewStatus } from "@/modules/reviews/domain/review";
import { isReviewStatus, reviewsForModerator } from "@/modules/reviews/service/reviews";

const TONE: Record<ReviewStatus, "orange" | "success" | "danger"> = { pending: "orange", approved: "success", rejected: "danger" };
const TABS: readonly ReviewStatus[] = ["pending", "approved", "rejected"];

export default async function AdminReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const status: ReviewStatus = isReviewStatus(query.status) ? query.status : "pending";
  const loc = isLocale(locale) ? locale : "fa";
  const { data } = await adminPage(locale, (actor) => reviewsForModerator(actor, status, Number(query.page ?? 1), loc), "/admin/reviews");
  const t = await getTranslations("AdminReviews");

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} testId="admin-reviews-heading" />
      <Card>
        <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label={t("title")}>
          {TABS.map((s) => (
            <Link
              key={s}
              href={s === "pending" ? "/admin/reviews" : `/admin/reviews?status=${s}`}
              aria-current={s === status ? "page" : undefined}
              className={
                s === status
                  ? "inline-flex items-center gap-1.5 rounded-full bg-brand-orange-strong px-3 py-1.5 font-semibold text-white"
                  : "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 hover:bg-accent"
              }
              data-testid={`reviews-tab-${s}`}
            >
              {t(`tabs.${s}`)}
              <span className="tabular-nums">{formatCount(data.counts[s], loc)}</span>
            </Link>
          ))}
        </nav>

        {data.reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="reviews-empty">
            {t(`empty.${status}`)}
          </p>
        ) : (
          <ul className="divide-y" data-testid="admin-reviews-list">
            {data.reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between" data-testid="admin-review-row">
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={`/admin/products/${r.product.id}`} className="font-semibold hover:text-brand-orange-strong" data-testid="admin-review-product">
                      {r.product.title || t("untitled")}
                    </Link>
                    {r.product.sku ? (
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs" dir="ltr" title={t("sku")} data-testid="admin-review-sku">
                        {r.product.sku}
                      </span>
                    ) : null}
                    {r.product.inShop && r.product.slug ? (
                      <Link href={`/p/${r.product.slug}`} className="text-xs text-brand-orange-strong underline" target="_blank">
                        {t("viewInShop")}
                      </Link>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Stars value={r.rating} size="sm" label={t("ratingLabel", { rating: formatCount(r.rating, loc) })} />
                    <Badge tone={TONE[r.status]}>{t(`status.${r.status}`)}</Badge>
                  </div>
                  {r.body ? (
                    <p className="max-w-prose rounded-xl bg-muted/60 px-3 py-2 text-sm leading-7 whitespace-pre-line" dir="auto" data-testid="admin-review-body">
                      {r.body}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("ratingOnly")}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {t("by", { name: r.authorName })}
                    {r.phone ? (
                      <>
                        {" · "}
                        <bdi dir="ltr">{r.phone}</bdi>
                      </>
                    ) : null}
                    {" · "}
                    {formatDate(r.submittedAt, loc, { dateStyle: "medium", timeStyle: "short" })}
                    {r.decidedBy !== null && r.status !== "pending" ? ` · ${t("decidedBy", { name: r.decidedBy || "—" })}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {r.status !== "approved" ? (
                    <InlineAction action={decideReviewAction} label={t("approve")} tone="default" namespace="AdminReviews" testId="review-approve">
                      <input type="hidden" name="reviewId" value={r.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <input type="hidden" name="version" value={r.version} />
                    </InlineAction>
                  ) : null}
                  {r.status !== "rejected" ? (
                    <InlineAction action={decideReviewAction} label={r.status === "approved" ? t("unpublish") : t("reject")} tone="outline" namespace="AdminReviews" testId="review-reject">
                      <input type="hidden" name="reviewId" value={r.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input type="hidden" name="version" value={r.version} />
                    </InlineAction>
                  ) : null}
                  <InlineAction action={deleteReviewAction} label={t("delete")} tone="destructive" namespace="AdminReviews" confirm={t("deleteConfirm")} testId="review-delete">
                    <input type="hidden" name="reviewId" value={r.id} />
                  </InlineAction>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <Pagination path="/admin/reviews" params={status === "pending" ? {} : { status }} page={data.page} pages={data.pages} locale={loc} />
        </div>
      </Card>
    </>
  );
}
