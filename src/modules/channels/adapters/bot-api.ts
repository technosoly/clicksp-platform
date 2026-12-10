/**
 * Sends a post with a messenger's Bot API. Telegram
 * (https://core.telegram.org/bots/api, read 2026-12-10) and Bale
 * (https://docs.bale.ai, read 2026-12-10; Telegram-compatible, base
 * https://tapi.bale.ai) take the same calls:
 *
 * - POST {base}/bot{token}/sendPhoto, multipart/form-data: chat_id, photo
 *   (the file), caption (0-1024 characters), reply_markup (JSON);
 * - POST {base}/bot{token}/sendMessage, JSON: chat_id, text (1-4096), reply_markup;
 * - the answer is {"ok": true, "result": {"message_id": ...}} or
 *   {"ok": false, "error_code": ..., "description": "..."}.
 *
 * Telegram reads `parse_mode: "HTML"`; Bale has no parse_mode and is sent
 * none. The photo is uploaded (not passed as a link), so the messenger
 * never has to reach this store's server.
 *
 * The token is part of the address; it never appears in an error message or
 * a log line from here.
 */

export interface BotApiConfig {
  /** e.g. https://api.telegram.org, or a relay that forwards to it. */
  base: string;
  token: string;
  /** @channelusername or the numeric id. */
  chatId: string;
  /** Sends parse_mode: "HTML" (Telegram). */
  html: boolean;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface OutgoingPost {
  text: string;
  photo: { bytes: Uint8Array<ArrayBuffer>; name: string; type: string } | null;
  /** A button under the post that opens the product page (https only; messengers refuse others). */
  button: { text: string; url: string } | null;
}

/**
 * A post the messenger refused or that could not be sent. `permanent`: the
 * same post would be refused again (wrong channel, bot not an admin, bad
 * token), so it isn't retried automatically; otherwise (no answer, a timeout,
 * too many requests, the messenger's own error) it is.
 */
export class BotApiError extends Error {
  constructor(
    readonly permanent: boolean,
    message: string,
  ) {
    super(message);
    this.name = "BotApiError";
  }
}

const TIMEOUT_MS = 30_000;

function hide(text: string, token: string): string {
  return token ? text.split(token).join("***") : text;
}

export async function sendPost(config: BotApiConfig, post: OutgoingPost): Promise<{ messageId: bigint }> {
  const doFetch = config.fetch ?? fetch;
  const method = post.photo ? "sendPhoto" : "sendMessage";
  const url = `${config.base.replace(/\/+$/, "")}/bot${config.token}/${method}`;
  const markup = post.button && post.button.url.startsWith("https://") ? JSON.stringify({ inline_keyboard: [[{ text: post.button.text, url: post.button.url }]] }) : null;

  let body: BodyInit;
  const headers: Record<string, string> = {};
  if (post.photo) {
    const form = new FormData();
    form.set("chat_id", config.chatId);
    form.set("photo", new Blob([post.photo.bytes], { type: post.photo.type }), post.photo.name);
    form.set("caption", post.text);
    if (config.html) form.set("parse_mode", "HTML");
    if (markup) form.set("reply_markup", markup);
    body = form;
  } else {
    headers["content-type"] = "application/json";
    body = JSON.stringify({
      chat_id: config.chatId,
      text: post.text,
      ...(config.html ? { parse_mode: "HTML" } : {}),
      ...(markup ? { reply_markup: JSON.parse(markup) as unknown } : {}),
    });
  }

  let response: Response;
  try {
    response = await doFetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(config.timeoutMs ?? TIMEOUT_MS), redirect: "error" });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new BotApiError(false, name === "TimeoutError" ? "no answer in time" : hide(`could not connect: ${error instanceof Error ? error.message : String(error)}`, config.token).slice(0, 300));
  }

  let answer: { ok?: unknown; result?: { message_id?: unknown }; error_code?: unknown; description?: unknown } = {};
  try {
    answer = (await response.json()) as typeof answer;
  } catch {
    // Not JSON (a relay's or proxy's error page): judged by the HTTP status below.
  }
  const id = answer.result?.message_id;
  if (response.ok && answer.ok === true && (typeof id === "number" || typeof id === "string") && /^\d+$/.test(String(id))) {
    return { messageId: BigInt(id) };
  }
  const code = typeof answer.error_code === "number" ? answer.error_code : response.status;
  const description = hide(typeof answer.description === "string" ? answer.description : `HTTP ${response.status}`, config.token).slice(0, 300);
  // 400 (bad chat or text), 401 (bad token), 403 (bot not in the channel), 404 (no such bot) won't fix themselves.
  const permanent = [400, 401, 403, 404].includes(code);
  throw new BotApiError(permanent, `${code}: ${description}`);
}
