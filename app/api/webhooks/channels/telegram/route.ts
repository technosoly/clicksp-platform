import { acceptGitHubCallback } from "@/modules/channels/service/autopost";

/**
 * Where the telegram-post GitHub workflow (TELEGRAM_VIA=github) reports the
 * Telegram message ids of a product post it made or edited, so the store can
 * edit the post when the product changes. No session: each run carries a
 * one-time token whose hash the store keeps until the answer arrives.
 */
export const dynamic = "force-dynamic";

const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 8192) return reply(413);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 8192) return reply(413);
    body = JSON.parse(text) as unknown;
  } catch {
    return reply(400);
  }
  const result = await acceptGitHubCallback(body);
  return reply(result === "ok" ? 204 : result === "invalid" ? 400 : 404);
}
