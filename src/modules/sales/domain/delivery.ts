/**
 * The two ways a customer gets an order (pure, safe for client components):
 * 'shipping' — sent by carrier, carriage paid by the customer on delivery,
 * so the order carries no shipping charge; 'pickup' — collected at the store.
 */
export const DELIVERY_METHODS = ["shipping", "pickup"] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];
export const isDeliveryMethod = (value: unknown): value is DeliveryMethod => DELIVERY_METHODS.includes(value as DeliveryMethod);
