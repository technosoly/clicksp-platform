import { describe, expect, it } from "vitest";
import { BotApiError, deleteMessage, editCaption, editText, sendPhotos, sendText, type BotApiConfig } from "../adapters/bot-api";

const TOKEN = "123456789:AAH-secret_token_value_0123456789";
const calls: { url: string; init: RequestInit }[] = [];
const answer = (status: number, body: unknown) => async (url: string | URL | Request, init?: RequestInit) => {
  calls.push({ url: String(url), init: init ?? {} });
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
};
const config = (fetchImpl: unknown, html = true): BotApiConfig => ({ base: "https://api.telegram.org/", token: TOKEN, chatId: "@clicksp", html, fetch: fetchImpl as typeof fetch });
const photo = (n: number) => ({ bytes: new Uint8Array([n]), type: "image/jpeg" });

describe("Bot API adapter", () => {
  it("sends several photos as one album with the caption on the first photo", async () => {
    calls.length = 0;
    const id = await sendPhotos(config(answer(200, { ok: true, result: [{ message_id: 70 }, { message_id: 71 }, { message_id: 72 }] })), [photo(1), photo(2), photo(3)], "<b>x</b>");
    expect(id).toBe(70n);
    expect(calls[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMediaGroup`);
    const form = calls[0]!.init.body as FormData;
    expect(form.get("chat_id")).toBe("@clicksp");
    expect(JSON.parse(String(form.get("media")))).toEqual([
      { type: "photo", media: "attach://photo0", caption: "<b>x</b>", parse_mode: "HTML" },
      { type: "photo", media: "attach://photo1" },
      { type: "photo", media: "attach://photo2" },
    ]);
    expect((form.get("photo2") as File).type).toBe("image/jpeg");
  });

  it("sends one photo with sendPhoto; Bale gets no parse_mode", async () => {
    calls.length = 0;
    await sendPhotos(config(answer(200, { ok: true, result: { message_id: 5 } }), false), [photo(1)], "x");
    expect(calls[0]!.url).toMatch(/\/sendPhoto$/);
    const form = calls[0]!.init.body as FormData;
    expect(form.get("caption")).toBe("x");
    expect(form.get("parse_mode")).toBeNull();
    expect(form.get("photo")).toBeInstanceOf(File);
  });

  it("replies to the album: reply_parameters on Telegram, reply_to_message_id on Bale", async () => {
    calls.length = 0;
    await sendText(config(answer(200, { ok: true, result: { message_id: 9 } })), "rest", 70n);
    await sendText(config(answer(200, { ok: true, result: { message_id: 9 } }), false), "rest", 70n);
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ chat_id: "@clicksp", text: "rest", parse_mode: "HTML", reply_parameters: { message_id: 70 } });
    expect(JSON.parse(String(calls[1]!.init.body))).toMatchObject({ reply_to_message_id: 70 });
    expect(JSON.parse(String(calls[1]!.init.body))).not.toHaveProperty("parse_mode");
  });

  it("edits a caption or a text; 'message is not modified' counts as done; a deleted reply is not an error", async () => {
    calls.length = 0;
    await editCaption(config(answer(200, { ok: true, result: true })), 70n, "new");
    expect(calls[0]!.url).toMatch(/\/editMessageCaption$/);
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ message_id: 70, caption: "new" });
    await expect(editText(config(answer(400, { ok: false, error_code: 400, description: "Bad Request: message is not modified" })), 71n, "same")).resolves.toBeUndefined();
    await expect(editText(config(answer(400, { ok: false, error_code: 400, description: "Bad Request: message to edit not found" })), 71n, "x")).rejects.toMatchObject({ permanent: true });
    await expect(deleteMessage(config(answer(400, { ok: false, error_code: 400, description: "Bad Request: message to delete not found" })), 71n)).resolves.toBeUndefined();
  });

  it("a refusal (bot not admin, wrong channel) is permanent; the token never shows in the error", async () => {
    const refused = sendText(config(answer(403, { ok: false, error_code: 403, description: `Forbidden: bot ${TOKEN} is not a member of the channel chat` })), "x");
    await expect(refused).rejects.toMatchObject({ permanent: true });
    await expect(refused).rejects.toThrow(/^403: Forbidden: bot \*\*\* is not a member/);
  });

  it("too many requests, a server error, a non-JSON relay page or no connection are retried", async () => {
    for (const fetchImpl of [answer(429, { ok: false, error_code: 429, description: "Too Many Requests: retry after 5" }), answer(502, "<html>Bad gateway</html>")]) {
      await expect(sendText(config(fetchImpl), "x")).rejects.toMatchObject({ permanent: false });
    }
    const offline = async () => {
      throw new TypeError(`fetch failed for https://api.telegram.org/bot${TOKEN}/sendMessage`);
    };
    const error = await sendText(config(offline), "x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BotApiError);
    expect((error as BotApiError).permanent).toBe(false);
    expect((error as BotApiError).message).not.toContain(TOKEN);
  });

  it("an answer without a message id is not a success", async () => {
    await expect(sendText(config(answer(200, { ok: true, result: {} })), "x")).rejects.toBeInstanceOf(BotApiError);
  });
});
