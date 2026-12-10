import "server-only";
import { env } from "@/lib/env";
import type { ChannelKey } from "../domain/channels";
import type { BotApiConfig } from "./bot-api";

/**
 * The channels this server can post to: a bot token and a channel in the
 * server environment (never in the database or the browser). Null when the
 * channel isn't set up here.
 */
export function channelConfig(channel: ChannelKey): BotApiConfig | null {
  const e = env();
  if (channel === "telegram") {
    return e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID ? { base: e.TELEGRAM_API_BASE, token: e.TELEGRAM_BOT_TOKEN, chatId: e.TELEGRAM_CHAT_ID, html: true } : null;
  }
  return e.BALE_BOT_TOKEN && e.BALE_CHAT_ID ? { base: e.BALE_API_BASE, token: e.BALE_BOT_TOKEN, chatId: e.BALE_CHAT_ID, html: false } : null;
}

/** Whether the messenger's address was changed (a relay), for the admin page. */
export function usesRelay(channel: ChannelKey): boolean {
  const e = env();
  return channel === "telegram" ? new URL(e.TELEGRAM_API_BASE).host !== "api.telegram.org" : new URL(e.BALE_API_BASE).host !== "tapi.bale.ai";
}
