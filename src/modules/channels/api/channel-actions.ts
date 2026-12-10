"use server";

import { runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import { resendProduct, setAutopost } from "../service/autopost";

/** Server Actions for the store's channels; the service authorizes every call. */

export async function setAutopostAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const on = text(form, "autopost") === "on";
    const result = await setAutopost(actor, text(form, "channel"), on);
    return result.status === "ok" ? { ok: true, message: on ? "switchedOn" : "switchedOff" } : { error: result.status };
  });
}

export async function resendProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await resendProduct(actor, text(form, "productId"), text(form, "channel"));
    return result.status === "ok" ? { ok: true, message: "resendQueued" } : { error: result.status };
  });
}
