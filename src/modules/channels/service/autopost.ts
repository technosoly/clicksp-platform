import "server-only";
import { z } from "zod";
import { createTranslator } from "next-intl";
import { db, transaction } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import { randomToken, sha256Hex } from "@/lib/security/tokens";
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
import { BotApiError, deleteMessage, editCaption, editText, sendPhotos, sendText, type BotApiConfig, type Photo } from "../adapters/bot-api";
import { dispatchToGitHub, type GitHubRelayConfig } from "../adapters/github-relay";
import { channelConfig, GITHUB_CHAT_PLACEHOLDER, routeOf, type ChannelTarget } from "../adapters/registry";
import {
  CHANNELS,
  editAction,
  GITHUB_POST_EVENT,
  isChannel,
  postLink,
  PRODUCT_CHANGED_TOPIC,
  PRODUCT_PUBLISHED_TOPIC,
  PRODUCT_RESEND_TOPIC,
  resendChannels,
  shouldPost,
  type ChannelKey,
  type PostStatus,
} from "../domain/channels";
import { balePost, CAPTION_LIMIT, MESSAGE_LIMIT, telegramPost, type PostProduct } from "../domain/post-text";
import {
  notePostError,
  postCounts,
  postsForProduct,
  saveAwaitedEdit,
  saveCallback,
  saveCallbackError,
  saveEditedPost,
  saveFailedPost,
  saveRelayedPost,
  saveSentPost,
  type ChannelPostRow,
} from "../repo/channel-post-repo";

/**
 * Posts published products to the store's Telegram and Bale channels, and
 * keeps the posts in step with the product.
 *
 * - The outbox handlers post and edit in the background; saving a product
 *   never waits for a messenger and never fails because of one.
 * - Each channel needs its bot on the server (env) and, for automatic posts,
 *   its switch on in the admin (settings.store). "Send again" works whenever
 *   the bot is set up.
 * - A post is an album of the product's photos (at most 10). Telegram: the
 *   caption on the first photo has the name, product code, description, the
 *   price of each version ("name: price") and a link to the product page;
 *   what doesn't fit in 1024 characters goes in a reply. Bale (no caption
 *   edits): the photos, then the whole text as a reply.
 * - When the product's texts, versions or prices change, a database trigger
 *   writes channels.product_changed and the post's text is edited (photos
 *   are not: a new photo needs "Send again").
 * - Telegram can also go through GitHub (TELEGRAM_VIA=github): the post or
 *   edit is handed to the telegram-post workflow, which sends the message ids
 *   back to the store (acceptGitHubCallback) with a one-time token.
 * - A messenger that doesn't answer is tried again later (outbox back-off);
 *   one that refuses (wrong channel, bot not an admin) is not, and the error
 *   shows on the product page.
 */

const t = createTranslator({ locale: "fa", messages: faMessages, namespace: "ChannelPost" });
const wording = () => ({ code: t("code"), price: t("price"), priceBefore: t("priceBefore"), link: t("link") });

/** The product page address: APP_URL/fa/p/<slug>, with brackets escaped for Bale's [text](link). */
export function productUrl(appUrl: string, slug: string): string {
  return `${appUrl.replace(/\/+$/, "")}/fa/p/${encodeURIComponent(slug).replace(/\(/g, "%28").replace(/\)/g, "%29")}`;
}

const appUrl = () => env().APP_URL.replace(/\/+$/, "");
/** Where the GitHub workflow sends back the message ids (app/api/webhooks/channels/telegram). */
const callbackUrl = () => `${appUrl()}/api/webhooks/channels/telegram`;

/** The product as its post shows it now, or null when it isn't in the shop. Read at send time, not at publish time. */
async function loadContent(productId: string) {
  const product = await productForSharing(productId);
  if (!product) return null;
  const unit = await getDisplayUnit();
  const money = (value: bigint) => formatMoney(value, { locale: "fa", unit });
  const post: PostProduct = {
    title: product.title,
    description: product.shortDescription,
    code: product.sku,
    prices: product.variants.map((v) => ({ name: v.name || v.sku, price: money(v.price), compareAtPrice: v.compareAtPrice ? money(v.compareAtPrice) : null })),
    url: productUrl(env().APP_URL, product.slug),
  };
  return { post, photoKeys: product.photoKeys };
}

/**
 * The texts of a post: Telegram's caption (1024 characters on a photo, 4096
 * on a text message) and the reply with the rest; Bale's whole text (sent
 * after the photos, so `caption` is its text and there is no rest). The hash
 * tells whether a post shows this text already.
 */
export function postTexts(channel: ChannelKey, post: PostProduct, hasMedia: boolean): { caption: string; rest: string | null; hash: string } {
  const texts = channel === "telegram" ? telegramPost(post, wording(), hasMedia ? CAPTION_LIMIT : MESSAGE_LIMIT) : { caption: balePost(post, wording()), rest: null };
  return { ...texts, hash: sha256Hex(JSON.stringify([channel, hasMedia, texts.caption, texts.rest])) };
}

async function photosAsJpeg(productId: string, keys: string[]): Promise<Photo[]> {
  const photos: Photo[] = [];
  for (const key of keys) {
    const bytes = await publicImageAsJpeg(key).catch((error: unknown) => {
      logger.warn("channel post: a photo could not be prepared, posting without it", { productId, error: String(error) });
      return null;
    });
    if (bytes) photos.push({ bytes, type: "image/jpeg" });
  }
  return photos;
}

/** Posts directly with the Bot API. The album is saved as soon as it is out, so a failed reply never posts the album twice. */
async function postDirect(channel: ChannelKey, config: BotApiConfig, productId: string, eventId: string, post: PostProduct, photos: Photo[]): Promise<bigint> {
  const hasMedia = photos.length > 0;
  const { caption, rest, hash } = postTexts(channel, post, hasMedia);
  const save = (messageId: bigint, textMessageId: bigint | null, contentHash: string | null) =>
    saveSentPost(db(), { productId, channel, chatId: config.chatId, messageId, textMessageId, hasMedia, contentHash, eventId, at: new Date() });

  if (channel === "bale") {
    // Bale can't edit a caption: the photos go alone and the text follows as a reply, which can be edited.
    const first = hasMedia ? await sendPhotos(config, photos, null) : null;
    if (first !== null) await save(first, null, null);
    const textId = await sendText(config, caption, first).catch(async (error: unknown) => {
      if (first !== null) await enqueueChange(productId); // the album is out: the text is added by the edit job
      throw error;
    });
    await save(first ?? textId, textId, hash);
    return first ?? textId;
  }
  const first = hasMedia ? await sendPhotos(config, photos, caption) : await sendText(config, caption);
  if (!rest) {
    await save(first, null, hash);
    return first;
  }
  await save(first, null, null);
  const textId = await sendText(config, rest, first).catch(async (error: unknown) => {
    await enqueueChange(productId); // the edit job adds the missing reply
    throw error;
  });
  await save(first, textId, hash);
  return first;
}

/** Asks for the post to be brought in step with the product (the edit job), a minute from now. */
async function enqueueChange(productId: string): Promise<void> {
  await enqueueOutboxEvent(db(), { topic: PRODUCT_CHANGED_TOPIC, aggregateType: "product", aggregateId: productId, payload: {}, availableAt: new Date(Date.now() + 60_000) });
}

/** Hands a Telegram post to the GitHub workflow; its message ids come back to acceptGitHubCallback. */
async function postViaGitHub(channel: ChannelKey, config: GitHubRelayConfig & { chatId: string }, productId: string, eventId: string, post: PostProduct, photoKeys: string[]): Promise<void> {
  const photoUrls = photoKeys.map((key) => `${appUrl()}${mediaUrl(key)}`);
  const { caption, rest, hash } = postTexts(channel, post, photoUrls.length > 0);
  const token = randomToken();
  await dispatchToGitHub(config, GITHUB_POST_EVENT, {
    action: "post",
    productId,
    eventId,
    caption,
    rest,
    photoUrls,
    messageId: null,
    textMessageId: null,
    hasMedia: photoUrls.length > 0,
    callbackUrl: callbackUrl(),
    callbackToken: token,
  });
  await saveRelayedPost(db(), { productId, channel, chatId: config.chatId, eventId, contentHash: hash, callbackTokenHash: sha256Hex(token), at: new Date() });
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

  // Nothing is posted if the product was unpublished meanwhile.
  const content = await loadContent(productId);
  if (!content) return;
  // Only a channel the server posts to itself needs the photos here; the GitHub workflow fetches them from the store.
  const photos = todo.some((x) => x.config.kind === "bot") ? await photosAsJpeg(productId, content.photoKeys) : [];

  let retry: string | null = null;
  for (const { channel, config } of todo) {
    try {
      if (config.kind === "github") {
        await postViaGitHub(channel, config, productId, event.id, content.post, content.photoKeys);
        logger.info("product post handed to GitHub for the channel", { productId, channel });
      } else {
        const messageId = await postDirect(channel, config, productId, event.id, content.post, photos);
        logger.info("product posted to channel", { productId, channel, messageId: messageId.toString() });
      }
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

/** Edits a post directly with the Bot API: the caption (or text), then the reply (edited, added or removed). */
async function editDirect(channel: ChannelKey, config: BotApiConfig, productId: string, row: ChannelPostRow & { messageId: bigint }, post: PostProduct): Promise<void> {
  const { caption, rest, hash } = postTexts(channel, post, row.hasMedia);
  if (channel === "bale") {
    // Photos without their text yet (the text failed, or a post from before albums): the text is added as a reply.
    if (row.textMessageId === null && row.hasMedia) {
      const textId = await sendText(config, caption, row.messageId);
      await saveEditedPost(db(), { productId, channel, contentHash: hash, textMessageId: textId });
      return;
    }
    await editText(config, row.textMessageId ?? row.messageId, caption);
    await saveEditedPost(db(), { productId, channel, contentHash: hash, textMessageId: row.textMessageId });
    return;
  }
  if (row.hasMedia) await editCaption(config, row.messageId, caption);
  else await editText(config, row.messageId, caption);
  let textId = row.textMessageId;
  if (rest && textId !== null) {
    await editText(config, textId, rest);
  } else if (rest) {
    textId = await sendText(config, rest, row.messageId);
  } else if (textId !== null) {
    await deleteMessage(config, textId);
    textId = null;
  }
  await saveEditedPost(db(), { productId, channel, contentHash: hash, textMessageId: textId });
}

async function editViaGitHub(channel: ChannelKey, config: GitHubRelayConfig, productId: string, eventId: string, row: ChannelPostRow & { messageId: bigint }, post: PostProduct): Promise<void> {
  const { caption, rest, hash } = postTexts(channel, post, row.hasMedia);
  const token = randomToken();
  await dispatchToGitHub(config, GITHUB_POST_EVENT, {
    action: "edit",
    productId,
    eventId,
    caption,
    rest,
    photoUrls: [],
    messageId: row.messageId.toString(),
    textMessageId: row.textMessageId?.toString() ?? null,
    hasMedia: row.hasMedia,
    callbackUrl: callbackUrl(),
    callbackToken: token,
  });
  await saveAwaitedEdit(db(), { productId, channel, contentHash: hash, callbackTokenHash: sha256Hex(token), at: new Date() });
}

/**
 * Outbox handler for channels.product_changed: edits each post that shows an
 * older text than the product has now. Waits (tries again later) while a
 * GitHub run is still due to report a post's message ids.
 */
export async function onChannelProductChanged(event: OutboxEvent): Promise<void> {
  const productId = event.aggregateId;
  const rows = await postsForProduct(db(), productId);
  if (rows.every((r) => r.status === "failed")) return;
  // An unpublished product's post is left as it is.
  const content = await loadContent(productId);
  if (!content) return;

  let retry: string | null = null;
  for (const row of rows) {
    const config: ChannelTarget | null = channelConfig(row.channel);
    if (!config) continue;
    const { hash } = postTexts(row.channel, content.post, row.hasMedia);
    const action = editAction(row, hash, new Date());
    if (action === "wait") {
      retry = `${row.channel}: waiting for the GitHub run to report the post`;
      continue;
    }
    if (action === "skip" || row.messageId === null) continue;
    const posted = { ...row, messageId: row.messageId };
    try {
      if (config.kind === "github") await editViaGitHub(row.channel, config, productId, event.id, posted, content.post);
      else await editDirect(row.channel, config, productId, posted, content.post);
      logger.info("channel post edited", { productId, channel: row.channel });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await notePostError(db(), { productId, channel: row.channel, error: message });
      if (error instanceof BotApiError && error.permanent) {
        logger.error("channel refused the edit of the product post", { productId, channel: row.channel, error: message });
      } else {
        logger.warn("channel post edit failed; will retry", { productId, channel: row.channel, error: message });
        retry = `${row.channel}: ${message}`;
      }
    }
  }
  if (retry) throw new Error(retry);
}

export const CHANNEL_OUTBOX_HANDLERS = [
  [PRODUCT_PUBLISHED_TOPIC, onChannelEvent],
  [PRODUCT_RESEND_TOPIC, onChannelEvent],
  [PRODUCT_CHANGED_TOPIC, onChannelProductChanged],
] as const;

// GitHub workflow's answer ----------------------------------------------------

const messageIdSchema = z.union([z.number().int().positive(), z.string().regex(/^\d{1,19}$/)]).transform((v) => BigInt(v));

const callbackSchema = z.object({
  product_id: z.uuid(),
  token: z.string().min(20).max(100),
  ok: z.boolean(),
  message_id: messageIdSchema.nullish(),
  text_message_id: messageIdSchema.nullish(),
  has_media: z.boolean().default(true),
  error: z.string().max(500).nullish(),
});

/**
 * The telegram-post workflow reports what it did: the message ids of the post
 * it made or edited, or its error. Accepted only with the one-time token of
 * the run the store is waiting for; then the edit job checks that the post
 * shows the product as it is now. No session: the token is the credential.
 */
export async function acceptGitHubCallback(body: unknown): Promise<"ok" | "invalid" | "unknown"> {
  const parsed = callbackSchema.safeParse(body);
  if (!parsed.success) return "invalid";
  const input = parsed.data;
  const tokenHash = sha256Hex(input.token);
  if (!input.ok || !input.message_id) {
    const known = await saveCallbackError(db(), { productId: input.product_id, channel: "telegram", callbackTokenHash: tokenHash, error: `GitHub: ${input.error ?? "the workflow could not post"}` });
    if (known) logger.warn("the GitHub workflow could not post or edit the product post", { productId: input.product_id });
    return known ? "ok" : "unknown";
  }
  const messageId = input.message_id;
  const known = await transaction(async (tx) => {
    const saved = await saveCallback(tx, { productId: input.product_id, channel: "telegram", callbackTokenHash: tokenHash, messageId, textMessageId: input.text_message_id ?? null, hasMedia: input.has_media });
    if (saved) await enqueueOutboxEvent(tx, { topic: PRODUCT_CHANGED_TOPIC, aggregateType: "product", aggregateId: input.product_id, payload: {} });
    return saved;
  });
  if (known) logger.info("the GitHub workflow reported the product post", { productId: input.product_id, messageId: messageId.toString() });
  return known ? "ok" : "unknown";
}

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
