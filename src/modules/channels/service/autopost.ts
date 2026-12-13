import "server-only";
import { createTranslator } from "next-intl";
import { db, transaction } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import faMessages from "../../../../messages/fa.json";
import { recordAudit } from "@/modules/audit/service/audit";
import { productForSharing } from "@/modules/catalog/service/storefront";
import type { OutboxEvent } from "@/modules/jobs/domain/outbox";
import { enqueueOutboxEvent } from "@/modules/jobs/service/outbox";
import { publicImageAsJpeg } from "@/modules/media/service/images";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { channelAutopost, setChannelAutopost } from "@/modules/settings/service/channel-settings";
import { mediaUrl } from "@/modules/media/domain/image-rules";
import { BotApiError, sendPost, type OutgoingPost } from "../adapters/bot-api";
import { dispatchToGitHub } from "../adapters/github-relay";
import { channelConfig, GITHUB_CHAT_PLACEHOLDER, routeOf } from "../adapters/registry";
import { CHANNELS, GITHUB_POST_EVENT, isChannel, postLink, PRODUCT_PUBLISHED_TOPIC, PRODUCT_RESEND_TOPIC, resendChannels, shouldPost, type ChannelKey, type PostStatus } from "../domain/channels";
import { baleCaption, telegramCaption, type PostProduct } from "../domain/post-text";
import { postCounts, postsForProduct, saveFailedPost, saveRelayedPost, saveSentPost } from "../repo/channel-post-repo";

/**
 * Posts published products to the store's Telegram and Bale channels.
 *
 * - The outbox handler (onChannelEvent) posts in the background; a publish
 *   never waits for a messenger and never fails because of one.
 * - Each channel needs its bot on the server (env) and, for automatic posts,
 *   its switch on in the admin (settings.store). "Send again" works whenever
 *   the bot is set up.
 * - Telegram can also go through GitHub (TELEGRAM_VIA=github): the post is
 *   handed to the telegram-post workflow and recorded as "relayed"; GitHub's
 *   servers post it a minute or two later.
 * - Posts go in Persian, the store's language, with the main photo, the
 *   short description, the main price and a link to the product page.
 * - A messenger that doesn't answer is tried again later (outbox back-off);
 *   one that refuses the post (wrong channel, bot not an admin) is not, and
 *   the error shows on the product page.
 */

const t = createTranslator({ locale: "fa", messages: faMessages, namespace: "ChannelPost" });

/** The product page address: APP_URL/fa/p/<slug>, with brackets escaped for Bale's [text](link). */
export function productUrl(appUrl: string, slug: string): string {
  return `${appUrl.replace(/\/+$/, "")}/fa/p/${encodeURIComponent(slug).replace(/\(/g, "%28").replace(/\)/g, "%29")}`;
}

async function postFor(channel: ChannelKey, product: PostProduct, photo: Uint8Array<ArrayBuffer> | null): Promise<OutgoingPost> {
  const wording = { price: t("price"), priceBefore: t("priceBefore"), link: t("link") };
  return {
    text: channel === "telegram" ? telegramCaption(product, wording) : baleCaption(product, wording),
    photo: photo ? { bytes: photo, name: "product.jpg", type: "image/jpeg" } : null,
    button: { text: t("button"), url: product.url },
  };
}

/** Outbox handler for channels.product_published and channels.product_resend. */
export async function onChannelEvent(event: OutboxEvent): Promise<void> {
  const kind = event.topic === PRODUCT_RESEND_TOPIC ? "resend" : "published";
  const productId = event.aggregateId;
  let wanted: ChannelKey[];
  if (kind === "resend") {
    wanted = resendChannels(event.payload);
  } else {
    const switches = await channelAutopost();
    wanted = CHANNELS.filter((c) => switches[c]);
  }
  const ready = wanted.flatMap((c) => {
    const config = channelConfig(c);
    return config ? [{ channel: c, config }] : [];
  });
  if (ready.length === 0) return;

  const existing = new Map((await postsForProduct(db(), productId)).map((p) => [p.channel, p]));
  const todo = ready.filter(({ channel }) => shouldPost(kind, event.id, existing.get(channel) ?? null));
  if (todo.length === 0) return;

  // Read now, not at publish time: the post shows the product as it is (and nothing if it was unpublished meanwhile).
  const product = await productForSharing(productId);
  if (!product) return;
  const unit = await getDisplayUnit();
  const text: PostProduct = {
    title: product.title,
    shortDescription: product.shortDescription,
    price: formatMoney(product.price, { locale: "fa", unit }),
    compareAtPrice: product.compareAtPrice ? formatMoney(product.compareAtPrice, { locale: "fa", unit }) : null,
    url: productUrl(env().APP_URL, product.slug),
  };
  let photo: Uint8Array<ArrayBuffer> | null = null;
  // Only a channel the server posts to itself needs the photo here; the GitHub workflow fetches it from the store.
  if (product.photoKey && todo.some((t) => t.config.kind === "bot")) {
    photo = await publicImageAsJpeg(product.photoKey).catch((error: unknown) => {
      logger.warn("channel post: photo could not be prepared, posting text only", { productId, error: String(error) });
      return null;
    });
  }

  let retry: string | null = null;
  for (const { channel, config } of todo) {
    try {
      if (config.kind === "github") {
        const post = await postFor(channel, text, null);
        await dispatchToGitHub(config, GITHUB_POST_EVENT, {
          productId,
          eventId: event.id,
          text: post.text,
          photoUrl: product.photoKey ? `${env().APP_URL.replace(/\/+$/, "")}${mediaUrl(product.photoKey)}` : null,
          button: post.button,
        });
        await saveRelayedPost(db(), { productId, channel, chatId: config.chatId, eventId: event.id, at: new Date() });
        logger.info("product post handed to GitHub for the channel", { productId, channel });
        continue;
      }
      const { messageId } = await sendPost(config, await postFor(channel, text, photo));
      await saveSentPost(db(), { productId, channel, chatId: config.chatId, messageId, eventId: event.id, at: new Date() });
      logger.info("product posted to channel", { productId, channel, messageId: messageId.toString() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await saveFailedPost(db(), { productId, channel, chatId: config.chatId, eventId: event.id, error: message });
      if (error instanceof BotApiError && error.permanent) {
        logger.error("channel refused the product post", { productId, channel, error: message });
      } else {
        logger.warn("channel post failed; will retry", { productId, channel, error: message });
        retry = `${channel}: ${message}`;
      }
    }
  }
  // Channels already posted are skipped on the retry (shouldPost), so only the failed one is tried again.
  if (retry) throw new Error(retry);
}

export const CHANNEL_OUTBOX_HANDLERS = [
  [PRODUCT_PUBLISHED_TOPIC, onChannelEvent],
  [PRODUCT_RESEND_TOPIC, onChannelEvent],
] as const;

// Admin ----------------------------------------------------------------------

function adminId(actor: Actor): string {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("settings.store", "not_admin");
  return actor.userId;
}

/** The channels page: which bots are set up on the server, the switches, and how many posts went out. */
export async function channelsForAdmin(actor: Actor) {
  adminId(actor);
  await authorize(actor, "settings.store");
  const [switches, counts] = await Promise.all([channelAutopost(), postCounts(db())]);
  return CHANNELS.map((channel) => {
    const config = channelConfig(channel);
    const count = (status: PostStatus) => counts.find((c) => c.channel === channel && c.status === status)?.count ?? 0;
    const chatId = config && config.chatId !== GITHUB_CHAT_PLACEHOLDER ? config.chatId : null;
    return { channel, configured: config !== null, chatId, route: routeOf(channel), autopost: switches[channel], sent: count("sent") + count("relayed"), failed: count("failed") };
  });
}

export type ChannelResult = { status: "ok" } | { status: "not_found" } | { status: "not_configured" } | { status: "not_published" };

export async function setAutopost(actor: Actor, channel: string, on: boolean): Promise<ChannelResult> {
  adminId(actor);
  await authorize(actor, "settings.store");
  if (!isChannel(channel)) return { status: "not_found" };
  // Switching on needs the bot on the server; switching off always works.
  if (on && !channelConfig(channel)) return { status: "not_configured" };
  await setChannelAutopost(actor, channel, on);
  return { status: "ok" };
}

/** The channels the products list offers "Send to ..." for: those set up on the server, for admins with settings.store (else none). */
export async function channelsForProductList(actor: Actor): Promise<ChannelKey[]> {
  if (actor.kind !== "admin" || !actor.permissions.has("settings.store")) return [];
  await authorize(actor, "settings.store");
  return CHANNELS.filter((channel) => channelConfig(channel) !== null);
}

/** A product's posts, for its admin page (null for admins without settings.store). */
export async function productChannelPosts(actor: Actor, productId: string) {
  adminId(actor);
  if (!actor.permissions.has("settings.store")) return null;
  await authorize(actor, "settings.store");
  const [rows, switches] = await Promise.all([postsForProduct(db(), productId), channelAutopost()]);
  return CHANNELS.map((channel) => {
    const row = rows.find((r) => r.channel === channel) ?? null;
    return {
      channel,
      configured: channelConfig(channel) !== null,
      autopost: switches[channel],
      post: row ? { status: row.status, sentAt: row.sentAt, lastError: row.lastError, triedAt: row.updatedAt, link: postLink(channel, row.chatId, row.messageId) } : null,
    };
  });
}

/** "Send again": a new post of a published product to one channel, in the background. Audited. */
export async function resendProduct(actor: Actor, productId: string, channel: string): Promise<ChannelResult> {
  const userId = adminId(actor);
  await authorize(actor, "settings.store");
  if (!isChannel(channel)) return { status: "not_found" };
  if (!channelConfig(channel)) return { status: "not_configured" };
  if (!(await productForSharing(productId))) return { status: "not_published" };
  await transaction(async (tx) => {
    const eventId = await enqueueOutboxEvent(tx, { topic: PRODUCT_RESEND_TOPIC, aggregateType: "product", aggregateId: productId, payload: { channels: [channel] } });
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "channel_post.resend_requested", entityType: "product", entityId: productId, after: { channel, eventId } });
  });
  return { status: "ok" };
}
