import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { buildCsp, createNonce, needsStrictCsp } from "./src/lib/security/csp";
import { routing } from "./src/lib/i18n/routing";

const handleI18nRouting = createMiddleware(routing);
const dev = process.env.NODE_ENV === "development";
const STATIC_CSP = buildCsp("static", { dev });
const STATIC_CSP_PREVIEW = buildCsp("static", { dev, framing: "self" });

/**
 * Locale routing (next-intl) plus the Content-Security-Policy header.
 * Admin and account pages get a per-request nonce: it is put on the REQUEST
 * headers too, where Next.js reads it to add the nonce to its own scripts
 * (next-intl passes the request headers on when it rewrites or continues).
 */
export default function proxy(request: NextRequest) {
  // The page appearance editor previews store and sign-in pages in a frame on this same site.
  const preview = request.nextUrl.searchParams.get("look-preview") === "1";
  // The page builder's canvas: which page (or header / footer) the preview frame edits. Only from
  // our own query parameter; the page checks the signed-in Super Admin before it shows any draft.
  request.headers.delete("x-pb-edit");
  const edit = preview ? request.nextUrl.searchParams.get("pb-edit") : null;
  const editing = !!edit && /^[0-9a-f-]{36}$/i.test(edit);
  if (editing) request.headers.set("x-pb-edit", edit);
  // The canvas shows unpublished drafts in the Super Admin's session, so it always gets the strict nonce policy.
  const strict = editing || needsStrictCsp(request.nextUrl.pathname);
  const framing = preview ? "self" : "none";
  const csp = strict ? buildCsp("strict", { nonce: createNonce(), dev, framing }) : preview ? STATIC_CSP_PREVIEW : STATIC_CSP;
  if (strict) request.headers.set("content-security-policy", csp);
  const response = handleI18nRouting(request);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension (static assets).
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
