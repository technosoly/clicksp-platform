import "server-only";
import { db, transaction } from "@/lib/db";
import { normalizeIdentifier } from "@/lib/persian-text";
import { recordAudit } from "@/modules/audit/service/audit";
import { takeOrderStock } from "@/modules/inventory/service/stock";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { recordShipments } from "@/modules/shipping/service/shipments";
import { adminOrder, insertOutboxEvent, lockOrderForFulfilment, setActingUser, setOrderStatus } from "../repo/order-repo";

/**
 * Marking a paid order as shipped (order.fulfil; Store Staff only for orders
 * whose stock is all in their warehouses). One step: the order is locked,
 * moved paid -> processing -> shipped along the state machine the database
 * enforces (an order left in processing by the earlier two-step flow ships
 * from there), the held stock leaves the shelves as 'sale' movements, a
 * shipment is recorded with the carrier's tracking code when there is one,
 * and the change is audited and written to the outbox for customer messages.
 *
 * An order collected at the store (delivery 'pickup') is handed over in the
 * same step: it moves on to delivered, with no shipment or tracking code.
 */

export const FULFIL_STEPS = { ship: ["paid", "processing"] } as const;
export type FulfilStep = keyof typeof FULFIL_STEPS;
const NEXT = { ship: "shipped" } as const;

export type FulfilResult = { status: "ok"; next: "shipped" | "delivered" } | { status: "not_found" } | { status: "wrong_status" } | { status: "stock_mismatch" } | { status: "invalid"; field: string };

export const isFulfilStep = (step: string): step is FulfilStep => Object.hasOwn(FULFIL_STEPS, step);

function adminId(actor: Actor): string {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("order.fulfil", "not_admin");
  return actor.userId;
}

/** Tracking codes as carriers print them: letters and digits, 4 to 40. */
function trackingCode(input: string): string | null | "invalid" {
  const code = normalizeIdentifier(input);
  if (code === "") return null;
  return /^[A-Z0-9]{4,40}$/.test(code) ? code : "invalid";
}

/** True when the actor may fulfil an order whose stock sits in these warehouses. */
export function canFulfil(actor: Actor, warehouseIds: readonly string[]): boolean {
  const grant = actor.permissions.get("order.fulfil");
  if (!grant) return false;
  return grant.unscoped || (warehouseIds.length > 0 && warehouseIds.every((w) => grant.warehouseIds.has(w)));
}

export async function fulfilOrder(actor: Actor, orderNumber: string, step: FulfilStep, input: { trackingCode?: string } = {}): Promise<FulfilResult> {
  const userId = adminId(actor);
  if (!isFulfilStep(step)) return { status: "invalid", field: "step" };
  if (!/^\d{1,18}$/.test(orderNumber)) return { status: "not_found" };
  const order = await adminOrder(db(), BigInt(orderNumber));
  const warehouseIds = order ? [...new Set(order.reservations.map((r) => r.balance.warehouseId))] : [];
  try {
    await authorize(actor, "order.fulfil", { type: "order", id: order?.id, warehouseIds });
  } catch (error) {
    // As on the order screen: an order outside the actor's warehouses doesn't exist for them.
    if (error instanceof AuthzError && actor.permissions.has("order.fulfil")) return { status: "not_found" };
    throw error;
  }
  if (!order) return { status: "not_found" };
  const code = order.deliveryMethod === "pickup" ? null : trackingCode(input.trackingCode ?? "");
  if (code === "invalid") return { status: "invalid", field: "invalid_tracking" };

  class StockMismatch extends Error {}
  const done = await transaction(async (tx) => {
    const locked = await lockOrderForFulfilment(tx, order.id);
    if (!locked || !(FULFIL_STEPS[step] as readonly string[]).includes(locked.status)) return null;
    const pickup = locked.deliveryMethod === "pickup";
    await setActingUser(tx, userId);
    const at = new Date();
    {
      const taken = await takeOrderStock(tx, order.id, userId, locked.orderNumber.toString(), locked.items);
      // Rolls the whole step back: nothing ships when the held stock doesn't match the lines.
      if (!taken) throw new StockMismatch();
      const itemOf = new Map(locked.items.map((i) => [i.variantId, i.id]));
      const byWarehouse = new Map<string, { orderItemId: string; quantity: number }[]>();
      for (const t of taken) {
        const orderItemId = itemOf.get(t.variantId)!;
        const list = byWarehouse.get(t.warehouseId) ?? [];
        const same = list.find((l) => l.orderItemId === orderItemId);
        if (same) same.quantity += t.quantity;
        else list.push({ orderItemId, quantity: t.quantity });
        byWarehouse.set(t.warehouseId, list);
      }
      // Orders placed before the fixed delivery methods ship only when they had a carrier method.
      const ships = pickup ? false : locked.deliveryMethod === "shipping" || locked.shippingMethodId !== null;
      if (ships && byWarehouse.size > 0) await recordShipments(tx, { orderId: order.id, methodId: locked.shippingMethodId, trackingCode: code, at, byWarehouse });
    }
    if (locked.status === "paid") await setOrderStatus(tx, order.id, "processing", null);
    await setOrderStatus(tx, order.id, NEXT[step], null);
    if (pickup) await setOrderStatus(tx, order.id, "delivered", null);
    const next = pickup ? "delivered" : NEXT[step];
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: `order.${next}`,
      entityType: "order",
      entityId: order.id,
      before: { status: locked.status },
      after: { status: next, ...(code ? { trackingCode: code } : {}) },
    });
    await insertOutboxEvent(tx, {
      topic: `order.${next}`,
      aggregateType: "order",
      aggregateId: order.id,
      payload: { orderNumber: locked.orderNumber.toString(), ...(code ? { trackingCode: code } : {}) },
      dedupeKey: `order.${next}:${order.id}`,
    });
    return next;
  }).catch((error: unknown) => {
    if (error instanceof StockMismatch) return "stock_mismatch" as const;
    throw error;
  });
  if (done === "stock_mismatch") return { status: "stock_mismatch" };
  return done ? { status: "ok", next: done } : { status: "wrong_status" };
}
