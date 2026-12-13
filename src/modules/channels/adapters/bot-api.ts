/**
 * Calls a messenger's Bot API. Telegram (https://core.telegram.org/bots/api,
 * read 2026-12-13) and Bale (https://docs.bale.ai, read 2026-12-13;
 * Telegram-compatible, base https://tapi.bale.ai) take the same calls:
 *
 * - sendPhoto (multipart: chat_id, photo, caption 0-1024) for one photo;
 * - sendMediaGroup (multipart: chat_id, media = JSON array of 2-10
 *   InputMediaPhoto whose `media` is "attach://<field>", plus the files) for
 *   an album; the first photo carries the caption; the answer is the array of
 *   sent messages;
 * - sendMessage (JSON: chat_id, text 1-4096), as a reply to the album
 *   (Telegram: reply_parameters; Bale: reply_to_message_id);
 * - editMessageCaption (Telegram only) and editMessageText (JSON: chat_id,
 *   message_id, caption / text) to follow the product's changes;
 * - deleteMessage (chat_id, message_id);
 * - the answer is {"ok": true, "result": ...} or {"ok": false, "error_code",
 *   "description"}.
 *
 * Telegram reads `parse_mode: "HTML"`; Bale has no parse_mode and is sent
 * none. Photos are uploaded (not passed as links), so the messenger never has
 * to reach this store's server.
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
  /** Telegram: sends parse_mode "HTML" and reply_parameters. Bale: neither. */
  html: boolean;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface Photo {
  bytes: Uint8Array<ArrayBuffer>;
  type: string;
}

/**
 * A call the messenger refused or that could not be made. `permanent`: the
 * same call would be refused again (wrong channel, bot not an admin, bad
 * token, message deleted), so it isn't retried automatically; otherwise (no
 * answer, a timeout, too many requests, the messenger's own error) it is.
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

const TIMEOUT_MS = 60_000;
export const ALBUM_MAX = 10;

function hide(text: string, token: string): string {
  return token ? text.split(token).join("***") : text;
}

async function call(config: BotApiConfig, method: string, payload: Record<string, unknown>, files: Photo[] = [], field = (i: number) => `photo${i}`): Promise<unknown> {
  const doFetch = config.fetch ?? fetch;
  const url = `${config.base.replace(/\/+$/, "")}/bot${config.token}/${method}`;
  let body: BodyInit;
  const headers: Record<string, string> = {};
  if (files.length > 0) {
    const form = new FormData();
    for (const [key, value] of Object.entries(payload)) form.set(key, typeof value === "string" ? value : JSON.stringify(value));
    files.forEach((f, i) => form.set(field(i), new Blob([f.bytes], { type: f.type }), `photo${i}.jpg`));
    body = form;
  } else {
    headers["content-type"] = "application/json";
    body = JSON.stringify(payload);
  }

  let response: Response;
  try {
    response = await doFetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(config.timeoutMs ?? TIMEOUT_MS), redirect: "error" });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new BotApiError(false, name === "TimeoutError" ? "no answer in time" : hide(`could not connect: ${error instanceof Error ? error.message : String(error)}`, config.token).slice(0, 300));
  }

  let answer: { ok?: unknown; result?: unknown; error_code?: unknown; description?: unknown } = {};
  try {
    answer = (await response.json()) as typeof answer;
  } catch {
    // Not JSON (a relay's or proxy's error page): judged by the HTTP status below.
  }
  if (response.ok && answer.ok === true) return answer.result;
  const code = typeof answer.error_code === "number" ? answer.error_code : response.status;
  const description = hide(typeof answer.description === "string" ? answer.description : `HTTP ${response.status}`, config.token).slice(0, 300);
  // 400 (bad chat, text or message), 401 (bad token), 403 (bot not in the channel), 404 (no such bot) won't fix themselves.
  throw new BotApiError([400, 401, 403, 404].includes(code), `${code}: ${description}`);
}

function messageId(value: unknown): bigint {
  const id = value && typeof value === "object" && "message_id" in value ? (value as { message_id: unknown }).message_id : undefined;
  if ((typeof id === "number" || typeof id === "string") && /^\d+$/.test(String(id))) return BigInt(id);
  throw new BotApiError(false, "the answer has no message id");
}

const parseMode = (config: BotApiConfig) => (config.html ? { parse_mode: "HTML" } : {});

/**
 * Posts 1-10 photos: one photo with sendPhoto, more as an album. The caption
 * (or none) goes on the first photo. Returns the first photo's message id.
 */
export async function sendPhotos(config: BotApiConfig, photos: Photo[], caption: string | null): Promise<bigint> {
  const list = photos.slice(0, ALBUM_MAX);
  if (list.length === 0) throw new BotApiError(true, "no photo to send");
  const withCaption = caption ? { caption, ...parseMode(config) } : {};
  if (list.length === 1) {
    return messageId(await call(config, "sendPhoto", { chat_id: config.chatId, ...withCaption }, list, () => "photo"));
  }
  const media = list.map((_, i) => ({ type: "photo", media: `attach://photo${i}`, ...(i === 0 ? withCaption : {}) }));
  const result = await call(config, "sendMediaGroup", { chat_id: config.chatId, media }, list);
  if (!Array.isArray(result) || result.length === 0) throw new BotApiError(false, "the answer has no messages");
  return messageId(result[0]);
}

/** A text message, optionally as a reply to `replyTo` (the album). Returns its message id. */
export async function sendText(config: BotApiConfig, text: string, replyTo: bigint | null = null): Promise<bigint> {
  const reply = replyTo === null ? {} : config.html ? { reply_parameters: { message_id: Number(replyTo), allow_sending_without_reply: true } } : { reply_to_message_id: Number(replyTo) };
  return messageId(await call(config, "sendMessage", { chat_id: config.chatId, text, ...parseMode(config), link_preview_options: { is_disabled: true }, ...reply }));
}

/** Telegram answers 400 "message is not modified" when the text is already the same: that is a success here. */
const unchanged = (error: unknown) => error instanceof BotApiError && /message is not modified/i.test(error.message);

export async function editCaption(config: BotApiConfig, id: bigint, caption: string): Promise<void> {
  try {
    await call(config, "editMessageCaption", { chat_id: config.chatId, message_id: Number(id), caption, ...parseMode(config) });
  } catch (error) {
    if (!unchanged(error)) throw error;
  }
}

export async function editText(config: BotApiConfig, id: bigint, text: string): Promise<void> {
  try {
    await call(config, "editMessageText", { chat_id: config.chatId, message_id: Number(id), text, ...parseMode(config), link_preview_options: { is_disabled: true } });
  } catch (error) {
    if (!unchanged(error)) throw error;
  }
}

/** Deletes a message; one already gone is not an error. */
export async function deleteMessage(config: BotApiConfig, id: bigint): Promise<void> {
  try {
    await call(config, "deleteMessage", { chat_id: config.chatId, message_id: Number(id) });
  } catch (error) {
    if (!(error instanceof BotApiError && error.permanent)) throw error;
  }
}
