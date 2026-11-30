/** The order states (sales.prisma, enum order_status). */
type OrderStatus = "pending_payment" | "paid" | "processing" | "shipped" | "delivered" | "cancelled" | "return_requested" | "returned" | "refunded";

/**
 * How the account panel names an order's state: the three steps a customer
 * follows (not paid, awaiting shipment, shipped); cancellations and returns
 * keep their own names.
 */
export type PanelStatus = "unpaid" | "awaiting_shipment" | "shipped" | "cancelled" | "return_requested" | "returned" | "refunded";

export function panelStatus(status: OrderStatus): PanelStatus {
  switch (status) {
    case "pending_payment":
      return "unpaid";
    case "paid":
    case "processing":
      return "awaiting_shipment";
    case "shipped":
    case "delivered":
      return "shipped";
    default:
      return status;
  }
}

/** A paid order gets a full invoice; an unpaid one a pro-forma. */
export const documentKind = (order: { paidAt: Date | null }): "invoice" | "proforma" => (order.paidAt ? "invoice" : "proforma");
