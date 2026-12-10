import "server-only";
import { CHANNEL_OUTBOX_HANDLERS } from "@/modules/channels/service/autopost";
import { onProductChanged } from "@/modules/search/service/product-search";
import type { OutboxHandler } from "../domain/outbox";

/**
 * Which module handles which outbox topic. Topics not listed here wait in the
 * outbox until a module handles them (order messages once an SMS provider is
 * connected, for example).
 */
export const OUTBOX_HANDLERS: ReadonlyMap<string, OutboxHandler> = new Map([
  ["search.product_changed", onProductChanged],
  // Posts newly published products to the store's Telegram and Bale channels.
  ...CHANNEL_OUTBOX_HANDLERS,
]);
