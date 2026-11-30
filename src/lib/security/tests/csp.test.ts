import { describe, expect, it } from "vitest";
import { buildCsp, createNonce, MAP_FRAME_SRC, needsStrictCsp } from "../csp";

describe("Content-Security-Policy", () => {
  it("uses the nonce policy on admin, account and customer sign-in pages only", () => {
    for (const path of ["/fa/admin", "/en/admin/login", "/fa/admin/people/users", "/fa/account", "/en/login", "/fa/cart", "/en/checkout", "/fa/preview/home"]) expect(needsStrictCsp(path)).toBe(true);
    for (const path of ["/fa", "/en/products/x", "/fa/administrator", "/fa/loginx", "/admin", "/fa/cartx"]) expect(needsStrictCsp(path)).toBe(false);
  });

  it("strict: nonce + strict-dynamic, no unsafe-inline scripts, no eval in production", () => {
    const csp = buildCsp("strict", { nonce: "abc", dev: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain("unsafe-eval");
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "upgrade-insecure-requests"]) expect(csp).toContain(d);
  });

  it("static storefront policy still blocks other origins, plugins and framing", () => {
    const csp = buildCsp("static", { dev: false });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("nonce-");
    expect(csp.replace(MAP_FRAME_SRC, "")).not.toMatch(/https?:/);
  });

  it("every page may frame Google's map embed and nothing else, so the Contact map loads after client-side navigation", () => {
    for (const csp of [buildCsp("static", { dev: false }), buildCsp("static", { dev: false, webPush: true }), buildCsp("strict", { nonce: "n", dev: false })]) {
      expect(csp).toContain("frame-src 'self' https://www.google.com/maps/embed;");
      expect(csp.match(/frame-src/g)).toHaveLength(1);
    }
  });

  it("web push adds Kavenegar's CDN to the storefront policy only", () => {
    const csp = buildCsp("static", { dev: false, webPush: true });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://cdn.kavenegar.com");
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://cdn.kavenegar.com");
    expect(csp).toContain("img-src 'self' blob: data: https://cdn.kavenegar.com");
    expect(csp).toContain("connect-src 'self' https://*.kavenegar.com");
    expect(csp).toContain("frame-ancestors 'none'");
    const strict = buildCsp("strict", { nonce: "n", dev: false, webPush: true });
    expect(strict).not.toContain("kavenegar");
  });

  it("development allows eval and the hot-reload socket", () => {
    const csp = buildCsp("strict", { nonce: "n", dev: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' ws: wss:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("nonces are random 128-bit base64 values", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(a);
  });
});
