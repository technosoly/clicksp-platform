import "server-only";
import { env } from "@/lib/env";
import type { ChannelKey } from "../domain/channels";
import type { BotApiConfig } from "./bot-api";
import type { GitHubRelayConfig } from "./github-relay";

/**
 * How this server posts to a channel, from the server environment (never the
 * database or the browser), or null when the channel isn't set up here:
 * - bot: calls the messenger's Bot API itself (Bale; Telegram with TELEGRAM_VIA=direct);
 * - github: hands Telegram posts to the GitHub Actions workflow (TELEGRAM_VIA=github).
 */
export type ChannelTarget = ({ kind: "bot" } & BotApiConfig) | ({ kind: "github"; chatId: string } & GitHubRelayConfig);

/** What is recorded as the channel when the workflow keeps it in its own secrets. */
export const GITHUB_CHAT_PLACEHOLDER = "github";

export function channelConfig(channel: ChannelKey): ChannelTarget | null {
  const e = env();
  if (channel === "telegram") {
    if (e.TELEGRAM_VIA === "github") {
      return e.GITHUB_DISPATCH_TOKEN ? { kind: "github", repo: e.GITHUB_DISPATCH_REPO, token: e.GITHUB_DISPATCH_TOKEN, chatId: e.TELEGRAM_CHAT_ID ?? GITHUB_CHAT_PLACEHOLDER } : null;
    }
    return e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID ? { kind: "bot", base: e.TELEGRAM_API_BASE, token: e.TELEGRAM_BOT_TOKEN, chatId: e.TELEGRAM_CHAT_ID, html: true } : null;
  }
  return e.BALE_BOT_TOKEN && e.BALE_CHAT_ID ? { kind: "bot", base: e.BALE_API_BASE, token: e.BALE_BOT_TOKEN, chatId: e.BALE_CHAT_ID, html: false } : null;
}

/** How the channel is reached, for the admin page: directly, through a relay address, or through GitHub. */
export function routeOf(channel: ChannelKey): "direct" | "relay" | "github" {
  const e = env();
  if (channel === "telegram") {
    if (e.TELEGRAM_VIA === "github") return "github";
    return new URL(e.TELEGRAM_API_BASE).host !== "api.telegram.org" ? "relay" : "direct";
  }
  return new URL(e.BALE_API_BASE).host !== "tapi.bale.ai" ? "relay" : "direct";
}
