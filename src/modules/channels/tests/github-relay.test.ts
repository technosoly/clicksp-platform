import { describe, expect, it } from "vitest";
import { shouldPost } from "../domain/channels";
import { BotApiError } from "../adapters/bot-api";
import { dispatchToGitHub } from "../adapters/github-relay";

const TOKEN = "github_pat_11AAAAAAA0secretsecretsecret_value";
const post = {
  action: "post" as const,
  productId: "p1",
  eventId: "e1",
  caption: "<b>x</b>",
  rest: null,
  photoUrls: ["https://clicksp.ir/media/img/a.webp", "https://clicksp.ir/media/img/b.webp"],
  messageId: null,
  textMessageId: null,
  hasMedia: true,
  callbackUrl: "https://clicksp.ir/api/webhooks/channels/telegram",
  callbackToken: "one-time-token-0123456789abcdef",
};

describe("GitHub relay for Telegram posts", () => {
  it("sends one repository_dispatch with the post as a single client_payload property", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    await dispatchToGitHub({ repo: "technosoly/clicksp-platform", token: TOKEN, fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch }, "telegram-post", post);
    expect(calls[0]!.url).toBe("https://api.github.com/repos/technosoly/clicksp-platform/dispatches");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      event_type: "telegram-post",
      client_payload: {
        post: {
          action: "post",
          product_id: "p1",
          event_id: "e1",
          caption: "<b>x</b>",
          rest: null,
          photo_urls: post.photoUrls,
          message_id: null,
          text_message_id: null,
          has_media: true,
          callback_url: post.callbackUrl,
          callback_token: post.callbackToken,
        },
      },
    });
  });

  it("a refused token is permanent, a rate limit or GitHub outage is retried, and the token never shows", async () => {
    const answer = (status: number, headers: Record<string, string> = {}) =>
      (async () => Response.json({ message: `Bad credentials ${TOKEN}` }, { status, headers })) as unknown as typeof fetch;
    const refused = await dispatchToGitHub({ repo: "o/r", token: TOKEN, fetch: answer(401) }, "telegram-post", post).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(BotApiError);
    expect((refused as BotApiError).permanent).toBe(true);
    expect((refused as BotApiError).message).not.toContain(TOKEN);
    for (const fetchImpl of [answer(403, { "x-ratelimit-remaining": "0" }), answer(403, { "retry-after": "60" }), answer(503)]) {
      await expect(dispatchToGitHub({ repo: "o/r", token: TOKEN, fetch: fetchImpl }, "telegram-post", post)).rejects.toMatchObject({ permanent: false });
    }
  });

  it("a post handed to GitHub counts as posted", () => {
    expect(shouldPost("published", "e2", { status: "relayed", eventId: "e1" })).toBe(false);
    expect(shouldPost("resend", "e1", { status: "relayed", eventId: "e1" })).toBe(false);
    expect(shouldPost("resend", "r2", { status: "relayed", eventId: "e1" })).toBe(true);
  });
});
