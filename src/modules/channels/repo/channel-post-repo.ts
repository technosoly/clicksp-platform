/** Database access for the channels module (`channel_posts`). */
import type { DbClient } from "@/lib/db";
import type { ChannelKey, PostStatus } from "../domain/channels";

export interface ChannelPostRow {
  channel: ChannelKey;
  status: PostStatus;
  chatId: string;
  messageId: bigint | null;
  eventId: string;
  lastError: string | null;
  sentAt: Date | null;
  updatedAt: Date;
}

const select = { channel: true, status: true, chatId: true, messageId: true, eventId: true, lastError: true, sentAt: true, updatedAt: true } as const;

export async function postsForProduct(client: DbClient, productId: string): Promise<ChannelPostRow[]> {
  return (await client.channelPost.findMany({ where: { productId }, select })) as ChannelPostRow[];
}

export async function saveSentPost(client: DbClient, input: { productId: string; channel: ChannelKey; chatId: string; messageId: bigint; eventId: string; at: Date }): Promise<void> {
  const data = { status: "sent", chatId: input.chatId, messageId: input.messageId, eventId: input.eventId, lastError: null, sentAt: input.at };
  await client.channelPost.upsert({
    where: { productId_channel: { productId: input.productId, channel: input.channel } },
    create: { productId: input.productId, channel: input.channel, ...data },
    update: data,
  });
}

/** A Telegram post handed to the GitHub Actions workflow (no message id is known here). */
export async function saveRelayedPost(client: DbClient, input: { productId: string; channel: ChannelKey; chatId: string; eventId: string; at: Date }): Promise<void> {
  const data = { status: "relayed", chatId: input.chatId, messageId: null, eventId: input.eventId, lastError: null, sentAt: input.at };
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

export async function postCounts(client: DbClient): Promise<{ channel: ChannelKey; status: PostStatus; count: number }[]> {
  const rows = await client.channelPost.groupBy({ by: ["channel", "status"], _count: { _all: true } });
  return rows.map((r) => ({ channel: r.channel as ChannelKey, status: r.status as PostStatus, count: r._count._all }));
}
