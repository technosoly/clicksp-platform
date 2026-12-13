/**
 * Hands a Telegram post to the GitHub Actions workflow
 * `.github/workflows/telegram-post.yml` (TELEGRAM_VIA=github), for a server
 * that can't reach Telegram: GitHub's own servers then call the Telegram
 * Bot API with the bot token and channel kept in the repository's secrets.
 *
 * POST https://api.github.com/repos/{owner}/{repo}/dispatches with
 * {"event_type": "telegram-post", "client_payload": {"post": {...}}}
 * (GitHub REST "Create a repository dispatch event", API version
 * 2022-11-28; at most 10 top-level properties in client_payload, so the post
 * is one). GitHub answers 204 No Content and starts the workflow, usually
 * within a minute; what Telegram then answers shows in the workflow run, not
 * here. The token needs "Contents: read and write" on that repository only.
 *
 * The token never appears in an error message from here.
 */
import { BotApiError } from "./bot-api";

export interface GitHubRelayConfig {
  repo: string;
  token: string;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * What the workflow does (snake_case, as the workflow reads it):
 * - action "post": posts the album (photos fetched from the store by the
 *   workflow) with the caption on its first photo, then `rest` as a reply;
 * - action "edit": edits the caption (or the text of a post without photos)
 *   and the reply: edits, sends or deletes it as `rest` asks.
 * Either way it then sends the message ids to `callback_url` with the
 * one-time `callback_token` (only its hash is kept in the database). The
 * texts are final Telegram HTML.
 */
export interface RelayedPost {
  action: "post" | "edit";
  productId: string;
  eventId: string;
  caption: string;
  rest: string | null;
  /** post: the product's photos on the store (public), at most 10. */
  photoUrls: string[];
  /** edit: the messages to change. */
  messageId: string | null;
  textMessageId: string | null;
  hasMedia: boolean;
  callbackUrl: string;
  callbackToken: string;
}

export async function dispatchToGitHub(config: GitHubRelayConfig, eventType: string, post: RelayedPost): Promise<void> {
  const doFetch = config.fetch ?? fetch;
  const payload = {
    action: post.action,
    product_id: post.productId,
    event_id: post.eventId,
    caption: post.caption,
    rest: post.rest,
    photo_urls: post.photoUrls,
    message_id: post.messageId,
    text_message_id: post.textMessageId,
    has_media: post.hasMedia,
    callback_url: post.callbackUrl,
    callback_token: post.callbackToken,
  };
  let response: Response;
  try {
    response = await doFetch(`https://api.github.com/repos/${config.repo}/dispatches`, {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${config.token}`,
        "content-type": "application/json",
        "user-agent": "clicksp-channels",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ event_type: eventType, client_payload: { post: payload } }),
      signal: AbortSignal.timeout(config.timeoutMs ?? 20_000),
      redirect: "error",
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new BotApiError(false, name === "TimeoutError" ? "GitHub: no answer in time" : `GitHub: could not connect: ${(error instanceof Error ? error.message : String(error)).split(config.token).join("***").slice(0, 300)}`);
  }
  if (response.status === 204 || response.ok) return;
  let message = `HTTP ${response.status}`;
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string") message = `${response.status}: ${body.message}`;
  } catch {
    // Not JSON.
  }
  // 401 bad token, 403 not allowed, 404 no such repository (or no access), 422 refused payload: they won't fix themselves.
  const permanent = [401, 403, 404, 422].includes(response.status) && response.headers.get("x-ratelimit-remaining") !== "0" && !response.headers.has("retry-after");
  throw new BotApiError(permanent, `GitHub ${message.split(config.token).join("***").slice(0, 300)}`);
}
