import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import { cookiesAreSecure } from "@/lib/http/secure-cookies";
import { requestMetaFromHeaders } from "@/lib/http/request-meta";
import { logger } from "@/lib/logger";
import { isBot } from "../domain/source";
import { recordPageView } from "../service/visits";

/**
 * Glue for POST /api/visits, which store pages call once per page view (see
 * components/store/visit-beacon). It answers 204 whatever happens, so the
 * page never waits or shows an error; failures are only logged.
 */

const Body = z.object({
  path: z.string().min(1).max(300),
  referrer: z.string().max(1000).nullable().optional(),
  utm: z.string().max(60).nullable().optional(),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VISITOR_COOKIE_DAYS = 365;
const cookieName = () => (cookiesAreSecure() ? "__Host-clicksp_vid" : "clicksp_vid");

// Per-IP flood guard, in this process: a store page view a second is plenty.
const LIMIT_PER_MINUTE = 60;
const recent = new Map<string, { windowStart: number; count: number }>();

/** IPv6 visitors are limited per /64 (one home or phone network), IPv4 per address. */
export function limitKey(ip: string | null): string {
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  const [head = "", tail = ""] = ip.split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail.split(":").filter(Boolean);
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

function overLimit(key: string, now: number): boolean {
  const entry = recent.get(key);
  if (!entry || now - entry.windowStart > 60_000) {
    // Drop expired windows first, then the oldest ones (Map keeps insertion order); never all at once.
    if (recent.size >= 10_000) {
      for (const [k, v] of recent) if (now - v.windowStart > 60_000) recent.delete(k);
      for (const k of recent.keys()) {
        if (recent.size < 9_000) break;
        recent.delete(k);
      }
    }
    recent.delete(key);
    recent.set(key, { windowStart: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > LIMIT_PER_MINUTE;
}

/** Only this site's own pages may report: a cross-site or scripted request is dropped. */
function sameOrigin(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    const host = new URL(origin).host;
    return host === new URL(env().APP_URL).host || host === headers.get("host");
  } catch {
    return false;
  }
}

function readCookie(headers: Headers, name: string): string | null {
  for (const part of headers.get("cookie")?.split(";") ?? []) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export async function handlePageView(request: Request): Promise<Response> {
  const response = new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const headers = request.headers;
  const meta = requestMetaFromHeaders(headers, env().TRUSTED_IP_HEADER);
  if (!sameOrigin(headers) || isBot(meta.userAgent) || overLimit(limitKey(meta.ipAddress), Date.now())) return response;
  if (Number(headers.get("content-length") ?? 0) > 2_000) return response;

  const text = await request.text().catch(() => "");
  if (text.length > 2_000) return response;
  let body: z.infer<typeof Body>;
  try {
    const parsed = Body.safeParse(JSON.parse(text));
    if (!parsed.success) return response;
    body = parsed.data;
  } catch {
    return response;
  }

  const name = cookieName();
  const existing = readCookie(headers, name);
  const visitorId = existing && UUID.test(existing) ? existing.toLowerCase() : randomUUID();
  if (visitorId !== existing) {
    const secure = cookiesAreSecure() ? "; Secure" : "";
    response.headers.append("Set-Cookie", `${name}=${visitorId}; Path=/; Max-Age=${VISITOR_COOKIE_DAYS * 86_400}; HttpOnly; SameSite=Lax${secure}`);
  }

  const ownHosts = [new URL(env().APP_URL).hostname, headers.get("host")?.split(":")[0] ?? ""].filter(Boolean);
  try {
    await recordPageView({ visitorId, path: body.path, referrer: body.referrer ?? null, utmSource: body.utm ?? null, ipAddress: meta.ipAddress, ownHosts });
  } catch (error) {
    logger.error("visit not recorded", { error: String(error) });
  }
  return response;
}
