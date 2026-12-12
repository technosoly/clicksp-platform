"use server";

import { refresh } from "next/cache";
import { currentRequestMeta } from "@/lib/http/server";
import { logger } from "@/lib/logger";
import { runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import { currentCustomer } from "@/modules/identity/service/current-customer";
import { deleteReview, decideReview, submitReview } from "../service/reviews";

/** Server Actions for product reviews; the customer and admin always come from the session. */

export type ReviewFormState = { status?: "saved" | "error"; error?: string; at?: number };

const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

/** A customer writes or changes their review of a product (store product page). */
export async function submitReviewAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const at = Date.now();
  // A field people never see: a form that fills it in is a bot. It is told the review was sent.
  if (field(form, "website") !== "") return { status: "saved", at };
  try {
    const locale = field(form, "locale") === "en" ? "en" : "fa";
    const result = await submitReview(
      await currentCustomer(),
      field(form, "productId"),
      { rating: field(form, "rating"), body: field(form, "body") },
      locale,
      await currentRequestMeta(),
    );
    if (result.status !== "ok") return { status: "error", error: result.status === "invalid" ? result.error : result.status, at };
    refresh();
    return { status: "saved", at };
  } catch (error) {
    logger.error("review submit failed", { error: String(error) });
    return { status: "error", error: "unexpected", at };
  }
}

export async function decideReviewAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const decision = text(form, "decision") === "approve" ? "approve" : "reject";
    const result = await decideReview(actor, text(form, "reviewId"), decision, text(form, "version"));
    return result.status === "ok" ? { ok: true, message: decision === "approve" ? "approved" : "rejected" } : { error: result.status };
  });
}

export async function deleteReviewAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await deleteReview(actor, text(form, "reviewId"));
    return result.status === "ok" ? { ok: true, message: "deleted" } : { error: result.status };
  });
}
