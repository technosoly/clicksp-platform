import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/lib/i18n/request.ts");

/**
 * Security headers applied to every response. The Content-Security-Policy is
 * set in proxy.ts (a per-request nonce on admin and account pages).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // HSTS is only honoured over HTTPS; the reverse proxy terminates TLS in production.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // The job runner (instrumentation.ts) loads pg-boss from node_modules at run time.
  serverExternalPackages: ["pg-boss"],
  reactStrictMode: true,
  // forbidden() and forbidden.tsx: admin pages answer 403 to a typed URL the
  // admin has no permission for (Next.js 16, still marked experimental).
  experimental: {
    authInterrupts: true,
    // Product photos are uploaded through Server Actions: 10 MB per image
    // (MAX_IMAGE_BYTES) plus multipart overhead. Both limits must allow it.
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
  },
  images: {
    formats: ["image/avif", "image/webp"],
    // Product images are served by app/media from our own storage, already
    // resized to several widths, so next/image optimization isn't used for them.
    remotePatterns: [],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // No page may be framed, except a page opened by the page appearance editor's preview
      // (?look-preview=1), and then only by this site itself (CSP frame-ancestors 'self', proxy.ts).
      // The page builder's custom code frames (app/api/builder/embed) set their own framing headers.
      { source: "/:path((?!api/builder/embed/).*)", missing: [{ type: "query", key: "look-preview" }], headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      { source: "/:path*", has: [{ type: "query", key: "look-preview" }], headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      // Scroll hero frames: the folder name is a version (v1, v2...), so they never change in place.
      { source: "/hero/scroll/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // About page header photo: same rule, the folder name (v1, v2...) is a version.
      { source: "/about/v:version/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Home slider photos: same rule, the folder name (v1, v2...) is a version.
      { source: "/hero/slides/v:version/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Home category tile photos: same rule, the folder name (v1, v2...) is a version.
      { source: "/home/categories/v:version/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default withNextIntl(nextConfig);
