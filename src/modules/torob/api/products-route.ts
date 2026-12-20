import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { parseTorobRequest } from "../domain/request";
import { checkTorobToken } from "../domain/token";
import { answerTorob } from "../service/feed";

/**
 * Glue for POST /api/torob/v3/products (Torob Product API v3,
 * https://github.com/torob/Torob-Sync/blob/main/product_api_v3.md).
 * Order: signed token first (401), then the body (400), then the database.
 */

/** Torob's bodies are a few kilobytes at most (100 addresses). */
const MAX_BODY = 256 * 1024;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

/** The host name Torob signs its tokens for: TOROB_API_AUDIENCE, else the host of APP_URL. */
export function torobAudience(): string {
  const { TOROB_API_AUDIENCE, APP_URL } = env();
  return TOROB_API_AUDIENCE ?? new URL(APP_URL).host;
}

export async function handleTorobProducts(request: Request): Promise<Response> {
  const check = checkTorobToken({
    token: request.headers.get("x-torob-token"),
    version: request.headers.get("x-torob-token-version"),
    audience: torobAudience(),
    now: new Date(),
  });
  if (!check.ok) {
    logger.warn("torob request refused", { reason: check.reason });
    return reply(401, { error: "unauthorized" });
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY) return reply(400, { error: "request body is too large" });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return reply(400, { error: "request body is too large" });
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: "request body is not valid JSON" });
  }
  const parsed = parseTorobRequest(body);
  if (!parsed.ok) return reply(400, { error: parsed.error });

  try {
    return reply(200, await answerTorob(parsed.request, env().APP_URL));
  } catch (error) {
    logger.error("torob answer failed", { error: String(error) });
    return reply(500, { error: "internal error" });
  }
}
