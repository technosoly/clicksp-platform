import { currentRequestMeta } from "@/lib/http/server";
import { logger } from "@/lib/logger";
import { currentAdmin } from "@/modules/identity/api/admin-guard";
import { adminActor } from "@/modules/identity/service/admin-auth";
import { globalCode } from "@/modules/appearance/service/appearance";
import { embedCode } from "@/modules/pagebuilder/service/builder";
import type { Actor } from "@/modules/rbac/domain/actor";

export const dynamic = "force-dynamic";

/**
 * The page builder's custom HTML and scripts (an "HTML / custom code"
 * element, or the site-wide custom code), served as a document of its own
 * for an iframe. The response's CSP `sandbox` gives it an opaque origin
 * even when opened directly: its scripts can't read this site's cookies or
 * storage, call its pages as the visitor, or touch the page around the
 * frame (ADR 0005). It may load from https addresses the Super Admin chose.
 */

const CSP = [
  "sandbox allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "script-src 'unsafe-inline' https:",
  "style-src 'unsafe-inline' https:",
  "img-src https: data: blob:",
  "media-src https: data: blob:",
  "font-src https: data:",
  "connect-src https:",
  "frame-src https:",
  "form-action https:",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

/** Reports the content's height to the frame's parent (our own script, not the Super Admin's). */
const HEIGHT_SCRIPT = `<script>(function(){function s(){parent.postMessage({type:"pb-embed-height",h:document.documentElement.scrollHeight},"*")}new ResizeObserver(s).observe(document.documentElement);addEventListener("load",s);s()})()</script>`;

function page(code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent;font-family:Tahoma,system-ui,sans-serif}</style></head><body>${code}${HEIGHT_SCRIPT}</body></html>`;
}

async function draftActor(): Promise<Actor | null> {
  const ctx = await currentAdmin();
  if (!ctx || ctx.mfa !== "ok") return null;
  return adminActor(ctx, await currentRequestMeta());
}

export async function GET(request: Request, { params }: { params: Promise<{ page: string; node: string }> }) {
  const { page: pageId, node } = await params;
  const draft = new URL(request.url).searchParams.get("draft") === "1";
  let code: string | null = null;
  try {
    const actor = draft ? await draftActor() : null;
    if (draft && !actor) return new Response("Not found", { status: 404 });
    code = pageId === "global" && node === "code" ? await globalCode(actor) : await embedCode(pageId, node, actor);
  } catch (error) {
    // A denied draft read (not a Super Admin) is just "not found".
    logger.warn("builder embed unavailable", { error: String(error) });
    code = null;
  }
  if (code === null) return new Response("Not found", { status: 404 });
  return new Response(page(code), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "X-Frame-Options": "SAMEORIGIN",
      "Cache-Control": draft ? "no-store" : "public, max-age=60",
      "Referrer-Policy": "no-referrer",
    },
  });
}
