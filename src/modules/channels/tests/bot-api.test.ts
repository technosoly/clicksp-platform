import { describe, expect, it } from "vitest";
import { BotApiError, sendPost, type BotApiConfig } from "../adapters/bot-api";

const TOKEN = "123456789:AAH-secret_token_value_0123456789";
const calls: { url: string; init: RequestInit }[] = [];
const answer = (status: number, body: unknown) => async (url: string | URL | Request, init?: RequestInit) => {
  calls.push({ url: String(url), init: init ?? {} });
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
};
const config = (fetchImpl: typeof fetch, html = true): BotApiConfig => ({ base: "https://api.telegram.org/", token: TOKEN, chatId: "@clicksp", html, fetch: fetchImpl });
const post = { text: "<b>x</b>", photo: null, button: { text: "خرید", url: "https://clicksp.ir/fa/p/x" } };

describe("Bot API adapter", () => {
  it("sends a photo as multipart with caption, HTML mode and a link button", async () => {
    calls.length = 0;
    const result = await sendPost(config(answer(200, { ok: true, result: { message_id: 77 } }) as typeof fetch), {
      ...post,
      photo: { bytes: new Uint8Array([1, 2, 3]), name: "product.jpg", type: "image/jpeg" },
    });
    expect(result.messageId).toBe(77n);
    expect(calls[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendPhoto`);
    const form = calls[0]!.init.body as FormData;
    expect(form.get("chat_id")).toBe("@clicksp");
    expect(form.get("caption")).toBe("<b>x</b>");
    expect(form.get("parse_mode")).toBe("HTML");
    expect(JSON.parse(String(form.get("reply_markup")))).toEqual({ inline_keyboard: [[{ text: "خرید", url: "https://clicksp.ir/fa/p/x" }]] });
    expect((form.get("photo") as File).type).toBe("image/jpeg");
  });

  it("sends text without a photo as JSON; no parse_mode for Bale; no button for a non-https address", async () => {
    calls.length = 0;
    await sendPost(config(answer(200, { ok: true, result: { message_id: 5 } }) as typeof fetch, false), { ...post, button: { text: "خرید", url: "http://localhost:3000/fa/p/x" } });
    expect(calls[0]!.url).toMatch(/\/sendMessage$/);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ chat_id: "@clicksp", text: "<b>x</b>" });
  });

  it("a refusal (bot not admin, wrong channel) is permanent; the token never shows in the error", async () => {
    const refused = sendPost(config(answer(403, { ok: false, error_code: 403, description: `Forbidden: bot ${TOKEN} is not a member of the channel chat` }) as typeof fetch), post);
    await expect(refused).rejects.toMatchObject({ permanent: true });
    await expect(refused).rejects.toThrow(/^403: Forbidden: bot \*\*\* is not a member/);
  });

  it("too many requests, a server error, a non-JSON relay page or no connection are retried", async () => {
    for (const fetchImpl of [answer(429, { ok: false, error_code: 429, description: "Too Many Requests: retry after 5" }), answer(502, "<html>Bad gateway</html>")]) {
      await expect(sendPost(config(fetchImpl as typeof fetch), post)).rejects.toMatchObject({ permanent: false });
    }
    const offline = (async () => {
      throw new TypeError(`fetch failed for https://api.telegram.org/bot${TOKEN}/sendMessage`);
    }) as typeof fetch;
    const error = await sendPost(config(offline), post).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BotApiError);
    expect((error as BotApiError).permanent).toBe(false);
    expect((error as BotApiError).message).not.toContain(TOKEN);
  });

  it("an answer without a message id is not a success", async () => {
    await expect(sendPost(config(answer(200, { ok: true, result: {} }) as typeof fetch), post)).rejects.toBeInstanceOf(BotApiError);
  });
});
