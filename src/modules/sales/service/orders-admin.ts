import "server-only";
import { db, transaction } from "@/lib/db";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";
import { recordAudit } from "@/modules/audit/service/audit";
import { releaseOrderHolds } from "@/modules/inventory/service/stock";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, authorizeAny, AuthzError } from "@/modules/rbac/service/authorize";
import { shipmentsOfOrder } from "@/modules/shipping/service/shipments";
import { provinceName } from "@/modules/shipping/service/provinces";
import { canFulfil, FULFIL_STEPS, type FulfilStep } from "./fulfilment";
import { parseOrderEdit, type OrderEditInput } from "../domain/order-edit";
import {
  adminOrder,
  adminOrderList,
  cancelUnpaidOrder,
  hasPaymentInProgress,
  insertOutboxEvent,
  lockOrderForEdit,
  lockUnpaidOrder,
  setActingUser,
  updateOrderDetails,
  type AdminOrderFilter,
} from "../repo/order-repo";

/**
 * Orders in the admin. Viewing needs `order.view`, which Store Staff hold
 * only for their warehouses: they see orders with stock held or taken there.
 * Cancelling needs `order.cancel` and correcting an order `order.edit`
 * (Super and Business Admin by default); both are audited.
 */

/** The admin list's tabs: an order left in processing counts as paid, a delivered one as shipped. */
export const ORDER_FILTERS = {
  pending_payment: ["pending_payment"],
  paid: ["paid", "processing"],
  shipped: ["shipped", "delivered"],
} as const;
export type OrderStatusFilter = keyof typeof ORDER_FILTERS;
export const ORDER_STATUSES = Object.keys(ORDER_FILTERS) as OrderStatusFilter[];

const LIST_SIZE = 100;

function adminId(actor: Actor, key: string): string {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError(key, "not_admin");
  return actor.userId;
}

/** The warehouses `order.view` covers: null = all. */
function viewScope(actor: Actor): string[] | null {
  const grant = actor.permissions.get("order.view");
  return !grant || grant.unscoped ? null : [...grant.warehouseIds];
}

/** The admin's search box: an order number, a name or part of a mobile number. */
function orderSearch(input: string | undefined): { query: string; search: AdminOrderFilter["search"] } {
  const query = normalizeForStorage(toEnDigits(input ?? "")).trim().slice(0, 60);
  if (!query) return { query: "", search: null };
  const digits = query.replace(/[\s-]/g, "");
  const isDigits = /^\+?\d+$/.test(digits);
  return {
    query,
    search: {
      orderNumber: /^\d{1,18}$/.test(digits) ? BigInt(digits) : null,
      text: query,
      // 0912… and +98912… both match the stored +98912…
      phone: isDigits && digits.length >= 4 ? digits.replace(/^(\+98|0098|0)/, "") : null,
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function ordersForAdmin(actor: Actor, status: string | null, options: { q?: string; customerId?: string } = {}) {
  adminId(actor, "order.view");
  await authorizeAny(actor, ["order.view"], "orders");
  const filter = ORDER_STATUSES.find((s) => s === status) ?? null;
  const { query, search } = orderSearch(options.q);
  const customerId = options.customerId && UUID.test(options.customerId) ? options.customerId : null;
  const rows = await adminOrderList(db(), viewScope(actor), { statuses: filter ? [...ORDER_FILTERS[filter]] : null, search, userId: customerId }, LIST_SIZE);
  return { rows, status: filter, q: query, limited: rows.length === LIST_SIZE };
}

export async function orderForAdmin(actor: Actor, orderNumber: string) {
  adminId(actor, "order.view");
  if (!/^\d{1,18}$/.test(orderNumber)) return null;
  const order = await adminOrder(db(), BigInt(orderNumber));
  if (!order) {
    await authorizeAny(actor, ["order.view"], "orders");
    return null;
  }
  const warehouseIds = [...new Set(order.reservations.map((r) => r.balance.warehouseId))];
  try {
    await authorize(actor, "order.view", { type: "order", id: order.id, warehouseIds });
  } catch (error) {
    // Staff outside the order's warehouses get "not found", not "forbidden",
    // so order numbers don't reveal other warehouses' orders (the denial is
    // still recorded as a security event by authorize).
    if (error instanceof AuthzError && actor.permissions.has("order.view")) return null;
    throw error;
  }
  const step: FulfilStep | null = (FULFIL_STEPS.ship as readonly string[]).includes(order.status) ? "ship" : null;
  return {
    order,
    canCancel: actor.permissions.has("order.cancel") && order.status === "pending_payment",
    canEdit: actor.permissions.has("order.edit") && EDITABLE.includes(order.status),
    // The next packing or shipping step, when this admin may take it.
    fulfilStep: step && canFulfil(actor, warehouseIds) ? step : null,
    shipments: await shipmentsOfOrder(order.id),
  };
}

export type AdminOrderResult = { status: "ok" } | { status: "not_found" } | { status: "invalid"; field: string } | { status: "not_cancellable" } | { status: "payment_in_progress" } | { status: "not_editable" };

/** Orders still open to corrections: not closed by cancellation, return or refund. */
const EDITABLE: readonly string[] = ["pending_payment", "paid", "processing", "shipped", "delivered", "return_requested"];

/**
 * Corrects an order's customer name and mobile, delivery method, delivery
 * address and note (order.edit). Amounts, lines and status never change
 * here. The change and its before/after values are audited.
 */
export async function updateOrderByAdmin(actor: Actor, orderNumber: string, input: OrderEditInput): Promise<AdminOrderResult> {
  const userId = adminId(actor, "order.edit");
  await authorize(actor, "order.edit");
  if (!/^\d{1,18}$/.test(orderNumber)) return { status: "not_found" };
  const parsed = parseOrderEdit(input);
  if (!parsed.success) return { status: "invalid", field: parsed.field };
  const data = parsed.data;
  const order = await adminOrder(db(), BigInt(orderNumber));
  if (!order) return { status: "not_found" };
  const address = data.address
    ? {
        recipientName: data.address.recipientName,
        phone: data.address.recipientPhone,
        provinceCode: data.address.provinceCode,
        province: provinceName(data.address.provinceCode, "fa"),
        city: data.address.city,
        addressLine: data.address.addressLine,
        plaque: data.address.plaque,
        unit: data.address.unit,
        postalCode: data.address.postalCode,
      }
    : null;
  const done = await transaction(async (tx) => {
    const locked = await lockOrderForEdit(tx, order.id);
    if (!locked) return "not_found" as const;
    if (!EDITABLE.includes(locked.status)) return "not_editable" as const;
    await setActingUser(tx, userId);
    const header = { customerName: data.customerName, customerPhone: data.customerPhone, customerNote: data.note, deliveryMethod: data.delivery };
    await updateOrderDetails(tx, order.id, header, address);
    const { addresses } = locked;
    const beforeHeader = { customerName: locked.customerName, customerPhone: locked.customerPhone, customerNote: locked.customerNote, deliveryMethod: locked.deliveryMethod };
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "order.updated",
      entityType: "order",
      entityId: order.id,
      before: { ...beforeHeader, address: addresses[0] ?? null },
      after: { ...header, address: address ?? addresses[0] ?? null },
    });
    return "ok" as const;
  });
  return { status: done };
}

/** Cancels an order that awaits payment and gives its stock back. */
export async function cancelOrderByAdmin(actor: Actor, orderNumber: string, reasonInput: string): Promise<AdminOrderResult> {
  const userId = adminId(actor, "order.cancel");
  await authorize(actor, "order.cancel");
  const reason = normalizeForStorage(reasonInput).trim();
  if (reason.length < 3 || reason.length > 500) return { status: "invalid", field: "reason_required" };
  if (!/^\d{1,18}$/.test(orderNumber)) return { status: "not_found" };
  const order = await adminOrder(db(), BigInt(orderNumber));
  if (!order) return { status: "not_found" };
  const done = await transaction(async (tx) => {
    if (!(await lockUnpaidOrder(tx, order.id))) return "not_cancellable" as const;
    // The bank is confirming a payment for it right now: wait for the result.
    if (await hasPaymentInProgress(tx, order.id)) return "payment_in_progress" as const;
    await setActingUser(tx, userId);
    await releaseOrderHolds(tx, order.id, "released");
    await cancelUnpaidOrder(tx, order.id, reason);
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "order.cancelled", entityType: "order", entityId: order.id, before: { status: order.status }, after: { status: "cancelled", reason } });
    await insertOutboxEvent(tx, { topic: "order.cancelled", aggregateType: "order", aggregateId: order.id, payload: { orderNumber: order.orderNumber.toString() }, dedupeKey: `order.cancelled:${order.id}` });
    return "ok" as const;
  });
  return { status: done };
}
