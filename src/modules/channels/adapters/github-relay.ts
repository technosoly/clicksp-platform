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

/** What the workflow posts: the caption is final (Telegram HTML); the photo is fetched from the store by the workflow. */
export interface RelayedPost {
  productId: string;
  eventId: string;
  text: string;
  /** The product's main photo on the store (public), or null. */
  photoUrl: string | null;
  button: { text: string; url: string } | null;
}

export async function dispatchToGitHub(config: GitHubRelayConfig, eventType: string, post: RelayedPost): Promise<void> {
  const doFetch = config.fetch ?? fetch;
  const button = post.button && post.button.url.startsWith("https://") ? post.button : null;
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
      body: JSON.stringify({ event_type: eventType, client_payload: { post: { product_id: post.productId, event_id: post.eventId, text: post.text, photo_url: post.photoUrl, button } } }),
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
