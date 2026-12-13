/** Database access for the channels module (`channel_posts`). */
import type { DbClient } from "@/lib/db";
import type { ChannelKey, PostStatus } from "../domain/channels";

export interface ChannelPostRow {
  channel: ChannelKey;
  status: PostStatus;
  chatId: string;
  messageId: bigint | null;
  textMessageId: bigint | null;
  hasMedia: boolean;
  contentHash: string | null;
  awaitingSince: Date | null;
  eventId: string;
  lastError: string | null;
  sentAt: Date | null;
  updatedAt: Date;
}

const select = { channel: true, status: true, chatId: true, messageId: true, textMessageId: true, hasMedia: true, contentHash: true, awaitingSince: true, eventId: true, lastError: true, sentAt: true, updatedAt: true } as const;

export async function postsForProduct(client: DbClient, productId: string): Promise<ChannelPostRow[]> {
  return (await client.channelPost.findMany({ where: { productId }, select, orderBy: { channel: "asc" } })) as ChannelPostRow[];
}

const NOT_AWAITING = { callbackTokenHash: null, awaitingSince: null } as const;

export async function saveSentPost(
  client: DbClient,
  input: { productId: string; channel: ChannelKey; chatId: string; messageId: bigint; textMessageId: bigint | null; hasMedia: boolean; contentHash: string | null; eventId: string; at: Date },
): Promise<void> {
  const data = {
    status: "sent",
    chatId: input.chatId,
    messageId: input.messageId,
    textMessageId: input.textMessageId,
    hasMedia: input.hasMedia,
    contentHash: input.contentHash,
    ...NOT_AWAITING,
    eventId: input.eventId,
    lastError: null,
    sentAt: input.at,
  };
  await client.channelPost.upsert({
    where: { productId_channel: { productId: input.productId, channel: input.channel } },
    create: { productId: input.productId, channel: input.channel, ...data },
    update: data,
  });
}

/** A Telegram post handed to the GitHub Actions workflow: its message ids come back later (saveCallback). */
export async function saveRelayedPost(
  client: DbClient,
  input: { productId: string; channel: ChannelKey; chatId: string; eventId: string; contentHash: string; callbackTokenHash: string; at: Date },
): Promise<void> {
  const data = {
    status: "relayed",
    chatId: input.chatId,
    messageId: null,
    textMessageId: null,
    hasMedia: true,
    contentHash: input.contentHash,
    callbackTokenHash: input.callbackTokenHash,
    awaitingSince: input.at,
    eventId: input.eventId,
    lastError: null,
    sentAt: input.at,
  };
  await client.channelPost.upsert({
    where: { productId_channel: { productId: input.productId, channel: input.channel } },
    create: { productId: input.productId, channel: input.channel, ...data },
    update: data,
  });
}

/**
 * Records a failed attempt. A product already posted keeps its post (a failed
 * "send again" leaves the earlier post standing): only the error is noted.
 */
export async function saveFailedPost(client: DbClient, input: { productId: string; channel: ChannelKey; chatId: string; eventId: string; error: string }): Promise<void> {
  const error = input.error.slice(0, 500);
  const where = { productId_channel: { productId: input.productId, channel: input.channel } };
  const existing = await client.channelPost.findUnique({ where, select: { status: true } });
  if (existing && existing.status !== "failed") {
    await client.channelPost.update({ where, data: { lastError: error } });
    return;
  }
  await client.channelPost.upsert({
    where,
    create: { productId: input.productId, channel: input.channel, status: "failed", chatId: input.chatId, eventId: input.eventId, lastError: error },
    update: { status: "failed", chatId: input.chatId, eventId: input.eventId, lastError: error },
  });
}

/** An edit made here (direct): the post now shows `contentHash`; the reply message may be new or gone. */
export async function saveEditedPost(client: DbClient, input: { productId: string; channel: ChannelKey; contentHash: string; textMessageId: bigint | null }): Promise<void> {
  await client.channelPost.update({
    where: { productId_channel: { productId: input.productId, channel: input.channel } },
    data: { contentHash: input.contentHash, textMessageId: input.textMessageId, lastError: null },
  });
}

/** An edit handed to GitHub: the run sends back the reply's id with this one-time token. */
export async function saveAwaitedEdit(client: DbClient, input: { productId: string; channel: ChannelKey; contentHash: string; callbackTokenHash: string; at: Date }): Promise<void> {
  await client.channelPost.update({
    where: { productId_channel: { productId: input.productId, channel: input.channel } },
    data: { contentHash: input.contentHash, callbackTokenHash: input.callbackTokenHash, awaitingSince: input.at, lastError: null },
  });
}

/**
 * The workflow's answer: the message ids of the post it made or edited. Taken
 * only with the token of the run the store is waiting for (then forgotten,
 * so it works once). Returns false when no post waits for that token.
 */
export async function saveCallback(
  client: DbClient,
  input: { productId: string; channel: ChannelKey; callbackTokenHash: string; messageId: bigint; textMessageId: bigint | null; hasMedia: boolean },
): Promise<boolean> {
  const { count } = await client.channelPost.updateMany({
    where: { productId: input.productId, channel: input.channel, callbackTokenHash: input.callbackTokenHash },
    data: { status: "sent", messageId: input.messageId, textMessageId: input.textMessageId, hasMedia: input.hasMedia, ...NOT_AWAITING, lastError: null },
  });
  return count === 1;
}

/** The workflow reported that it could not post or edit: the error shows on the product page. */
export async function saveCallbackError(client: DbClient, input: { productId: string; channel: ChannelKey; callbackTokenHash: string; error: string }): Promise<boolean> {
  const where = { productId: input.productId, channel: input.channel, callbackTokenHash: input.callbackTokenHash };
  const row = await client.channelPost.findFirst({ where, select: { messageId: true } });
  if (!row) return false;
  // A failed first post (no message yet) is "failed", so publishing or "Send again" can try again; a failed edit keeps the post.
  const data = row.messageId === null ? { status: "failed", ...NOT_AWAITING, lastError: input.error.slice(0, 500) } : { ...NOT_AWAITING, contentHash: null, lastError: input.error.slice(0, 500) };
  const { count } = await client.channelPost.updateMany({ where, data });
  return count === 1;
}

/** An error editing a post (the post itself stays). */
export async function notePostError(client: DbClient, input: { productId: string; channel: ChannelKey; error: string }): Promise<void> {
  await client.channelPost.update({ where: { productId_channel: { productId: input.productId, channel: input.channel } }, data: { lastError: input.error.slice(0, 500) } });
}

export async function postCounts(client: DbClient): Promise<{ channel: ChannelKey; status: PostStatus; count: number }[]> {
  const rows = await client.channelPost.groupBy({ by: ["channel", "status"], _count: { _all: true } });
  return rows.map((r) => ({ channel: r.channel as ChannelKey, status: r.status as PostStatus, count: r._count._all }));
}
