/**
 * The request body of Torob's Product API v3, one of four forms
 * (https://github.com/torob/Torob-Sync/blob/main/product_api_v3.md, 2.2):
 *
 *   {"page_urls": [...]}                       products at these addresses
 *   {"page_uniques": [...]}                    products with these unique ids (our codes)
 *   {"page": 1, "sort": "date_added_desc"}     a page of 100, newest first
 *   {"sort": "product_id_desc", "cursor"?: s}  cursor paging, 100 at a time
 *
 * No defaults: an empty or invalid body is a 400 with {"error": "..."}.
 */
import { z } from "zod";

export const TOROB_PAGE_SIZE = 100;
/** At most this many addresses or codes in one lookup. */
export const MAX_LOOKUP = 100;

export const TOROB_SORTS = ["date_added_desc", "date_updated_desc", "product_id_desc"] as const;
export type TorobSort = (typeof TOROB_SORTS)[number];

export type TorobRequest =
  | { kind: "urls"; urls: string[] }
  | { kind: "uniques"; uniques: string[] }
  | { kind: "page"; page: number; sort: TorobSort }
  | { kind: "cursor"; cursor: string | null };

export type ParsedRequest = { ok: true; request: TorobRequest } | { ok: false; error: string };

const list = (max: number) => z.array(z.string().trim().min(1).max(max)).min(1).max(MAX_LOOKUP);
/** Our cursors are version ids (UUIDs). */
const CURSOR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseTorobRequest(body: unknown): ParsedRequest {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) return { ok: false, error: "request body is empty or not a JSON object" };
  const b = body as Record<string, unknown>;

  if ("page_urls" in b) {
    const urls = list(1500).safeParse(b.page_urls);
    return urls.success ? { ok: true, request: { kind: "urls", urls: urls.data } } : { ok: false, error: `page_urls must be a list of 1 to ${MAX_LOOKUP} URLs` };
  }
  if ("page_uniques" in b) {
    const uniques = list(200).safeParse(b.page_uniques);
    return uniques.success ? { ok: true, request: { kind: "uniques", uniques: uniques.data } } : { ok: false, error: `page_uniques must be a list of 1 to ${MAX_LOOKUP} identifiers` };
  }

  if (b.sort === undefined || b.sort === null) return { ok: false, error: "sort parameter is not provided" };
  if (typeof b.sort !== "string" || !(TOROB_SORTS as readonly string[]).includes(b.sort)) return { ok: false, error: "sort parameter is invalid" };
  const sort = b.sort as TorobSort;

  if ("cursor" in b) {
    if (sort !== "product_id_desc") return { ok: false, error: "cursor pagination needs sort product_id_desc" };
    if ("page" in b || "limit" in b || "size" in b) return { ok: false, error: "cursor pagination must not include page, limit or size" };
    if (typeof b.cursor !== "string" || !CURSOR.test(b.cursor)) return { ok: false, error: "cursor parameter is invalid" };
    return { ok: true, request: { kind: "cursor", cursor: b.cursor.toLowerCase() } };
  }
  if (!("page" in b)) {
    if (sort === "product_id_desc") return { ok: true, request: { kind: "cursor", cursor: null } };
    return { ok: false, error: "page parameter is not provided" };
  }
  const page = z.number().int().min(1).max(1_000_000).safeParse(b.page);
  if (!page.success) return { ok: false, error: "page parameter is invalid" };
  return { ok: true, request: { kind: "page", page: page.data, sort } };
}

/**
 * The product slug in one of our product addresses (https://<host>/<fa|en>/p/<slug>),
 * ignoring query strings (UTM tags), fragments and a trailing slash; null for
 * anything else or another host.
 */
export function slugFromProductUrl(url: string, host: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.host.toLowerCase() !== host.toLowerCase() && parsed.host.toLowerCase() !== `www.${host.toLowerCase()}`) return null;
  const match = /^\/(?:fa|en)\/p\/([^/]+)\/?$/.exec(parsed.pathname);
  if (!match) return null;
  try {
    const slug = decodeURIComponent(match[1]!);
    return slug.length > 0 && slug.length <= 260 ? slug : null;
  } catch {
    return null;
  }
}
