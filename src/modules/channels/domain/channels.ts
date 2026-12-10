/**
 * Automatic posts of published products to the store's Telegram and Bale
 * channels. Publishing a product writes a `channels.product_published` outbox
 * event (catalog, same transaction); "Send again" on the product page writes
 * `channels.product_resend`. The handler posts to each channel at most once
 * per product (see shouldPost), so editing, unpublishing and publishing again,
 * or a repeated delivery of the same event never posts a product twice.
 */

export const CHANNELS = ["telegram", "bale"] as const;
export type ChannelKey = (typeof CHANNELS)[number];

export const isChannel = (value: unknown): value is ChannelKey => typeof value === "string" && (CHANNELS as readonly string[]).includes(value);

export const PRODUCT_PUBLISHED_TOPIC = "channels.product_published";
export const PRODUCT_RESEND_TOPIC = "channels.product_resend";

/**
 * A published product is posted about a minute later, not at once: the new
 * product form uploads the photos first, and a product unpublished again
 * within that minute (a slip) is not posted at all.
 */
export const POST_DELAY_MS = 60_000;

export type PostStatus = "sent" | "failed" | "relayed";

/** GitHub's event type for a Telegram post handed to the workflow (.github/workflows/telegram-post.yml). */
export const GITHUB_POST_EVENT = "telegram-post";

export interface PostRecord {
  /** relayed: handed to the GitHub Actions workflow, which posts it (counts as posted here). */
  status: PostStatus;
  /** The outbox event that made the post or the last attempt. */
  eventId: string;
}

/**
 * Whether this delivery should post the product to a channel that already has
 * `existing` (the last post or attempt there, or null).
 * - published: once per product and channel, ever; a failed attempt is tried again.
 *   A post handed to GitHub (relayed) counts as posted.
 * - resend: a new post, unless this very event already made it (a repeated delivery).
 */
export function shouldPost(kind: "published" | "resend", eventId: string, existing: PostRecord | null): boolean {
  if (!existing) return true;
  const done = existing.status !== "failed";
  if (kind === "published") return !done;
  return !(done && existing.eventId === eventId);
}

/** The channels a resend event names (anything else in the payload is ignored). */
export function resendChannels(payload: unknown): ChannelKey[] {
  const list = payload && typeof payload === "object" && "channels" in payload ? (payload as { channels: unknown }).channels : null;
  return Array.isArray(list) ? CHANNELS.filter((c) => list.includes(c)) : [];
}

/** A link to a post in a public Telegram channel (t.me/<username>/<id>); null for private channels and Bale. */
export function postLink(channel: ChannelKey, chatId: string, messageId: bigint | null): string | null {
  if (channel !== "telegram" || messageId === null || !/^@[A-Za-z][A-Za-z0-9_]{3,63}$/.test(chatId)) return null;
  return `https://t.me/${chatId.slice(1)}/${messageId}`;
}
