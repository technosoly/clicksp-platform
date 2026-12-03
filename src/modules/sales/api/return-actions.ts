"use server";

import { refresh } from "next/cache";
import { runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import { refundOrder } from "../service/returns";

/** Server Actions for refunds; the services authorize every call. */

const state = (result: { status: string; field?: string }, message: string): ActionState => {
  if (result.status === "ok") return { ok: true, message };
  return { error: result.status === "invalid" && result.field ? result.field : result.status };
};

export async function refundAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) =>
    state(
      await refundOrder(actor, text(form, "orderNumber"), {
        amount: text(form, "amount"),
        method: text(form, "method"),
        reason: text(form, "reason"),
        returnNumber: text(form, "returnNumber"),
        idempotencyKey: text(form, "idempotencyKey"),
        unit: text(form, "unit"),
      }),
      "refunded",
    ),
  );
}
