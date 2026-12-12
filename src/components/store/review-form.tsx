"use client";

import { useLocale, useTranslations } from "next-intl";
import { startTransition, useActionState, useState } from "react";
import { submitReviewAction, type ReviewFormState } from "@/modules/reviews/api/review-actions";
import { cn } from "@/lib/utils/cn";
import { STAR } from "./stars";

const MAX = 1000;

/**
 * The customer's review of a product: a required 1-5 star rating (a radio
 * group, so keyboards and screen readers can use it) and an optional comment.
 * The server checks everything again; the customer comes from the session.
 */
export function ReviewForm({ productId, initial }: { productId: string; initial: { rating: number; body: string } | null }) {
  const t = useTranslations("Reviews.form");
  const locale = useLocale();
  const digits = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US");
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(submitReviewAction, {});
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(initial?.body ?? "");
  const [missing, setMissing] = useState(false);
  const shown = hover || rating;

  if (state.status === "saved") {
    return (
      <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm text-success" data-testid="review-form-result">
        {t("sent")}
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (rating < 1) {
          setMissing(true);
          return;
        }
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
      noValidate
      data-testid="review-form"
    >
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="locale" value={locale} />
      {/* Left empty by people (hidden from them); bots fill it in. */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">
          {t("rating")}
          <span aria-hidden="true" className="ms-1 align-top text-xs font-bold text-brand-orange">
            *
          </span>
        </legend>
        <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                onChange={() => {
                  setRating(n);
                  setMissing(false);
                }}
                className="peer sr-only"
                aria-label={t("stars", { count: n, n: digits.format(n) })}
                data-testid={`review-star-${n}`}
              />
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className={cn(
                  "size-9 rounded-md p-0.5 transition duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-orange active:scale-90",
                  n <= shown ? "scale-105 text-brand-orange" : "text-muted-foreground/30",
                )}
                fill="currentColor"
              >
                <path d={STAR} />
              </svg>
            </label>
          ))}
          <span className="ms-2 text-sm text-muted-foreground" aria-live="polite">
            {shown ? t(`levels.${shown}`) : ""}
          </span>
        </div>
        {missing ? (
          <p role="alert" className="mt-1 text-sm text-destructive" data-testid="review-rating-missing">
            {t("ratingRequired")}
          </p>
        ) : null}
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="review-body" className="text-sm font-semibold">
          {t("comment")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
        </label>
        <textarea
          id="review-body"
          name="body"
          rows={4}
          maxLength={MAX}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          dir="auto"
          placeholder={t("placeholder")}
          className="w-full rounded-2xl border border-input bg-background px-3 py-2 text-sm leading-7 focus-visible:border-brand-orange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          data-testid="review-body"
        />
        <p className="text-end text-xs text-muted-foreground tabular-nums">
          {digits.format(body.length)} / {digits.format(MAX)}
        </p>
      </div>

      <p className="text-xs text-muted-foreground">{t("moderationNote")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-6 font-semibold text-primary-foreground shadow-md shadow-brand-orange/20 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-95 disabled:opacity-70"
          data-testid="review-submit"
        >
          {pending ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : null}
          {pending ? t("sending") : initial ? t("update") : t("send")}
        </button>
        {state.status === "error" ? (
          <p key={state.at} role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="review-form-result">
            {t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : t("errors.unexpected")}
          </p>
        ) : null}
      </div>
    </form>
  );
}
