"use server";

import { runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import { fulfilOrder, isFulfilStep } from "../service/fulfilment";
import { cancelOrderByAdmin, updateOrderByAdmin } from "../service/orders-admin";

/** Server Actions for the admin order screens; the service authorizes every call. */
export async function cancelOrderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await cancelOrderByAdmin(actor, text(form, "orderNumber"), text(form, "reason"));
    if (result.status === "ok") return { ok: true, message: "cancelled" };
    return { error: result.status === "invalid" ? result.field : result.status };
  });
}

/** Pack, ship (with an optional tracking code) or mark delivered. */
export async function fulfilOrderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const step = text(form, "step");
    if (!isFulfilStep(step)) return { error: "unexpected" };
    const result = await fulfilOrder(actor, text(form, "orderNumber"), step, { trackingCode: text(form, "trackingCode") });
    if (result.status === "ok") return { ok: true, message: result.next === "delivered" ? "handover" : step };
    return { error: result.status === "invalid" ? result.field : result.status };
  });
}

/** Corrects an order's customer, delivery method, address and note (order.edit). */
export async function updateOrderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await updateOrderByAdmin(actor, text(form, "orderNumber"), {
      customerName: text(form, "customerName"),
      customerPhone: text(form, "customerPhone"),
      delivery: text(form, "delivery"),
      note: text(form, "note"),
      recipientName: text(form, "recipientName"),
      recipientPhone: text(form, "recipientPhone"),
      provinceCode: text(form, "provinceCode"),
      city: text(form, "city"),
      addressLine: text(form, "addressLine"),
      plaque: text(form, "plaque"),
      unit: text(form, "unit"),
      postalCode: text(form, "postalCode"),
    });
    if (result.status === "ok") return { ok: true, message: "updated" };
    return { error: result.status === "invalid" ? result.field : result.status };
  });
}
