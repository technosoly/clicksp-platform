"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Reports each store page view for the admin Visits area: on the first page
 * with the referring site and the link's utm_source, then on every in-app
 * navigation (whose referrer is this site). Fire-and-forget with
 * sendBeacon, so it never delays the page. Not sent from the page builder's
 * preview frame.
 */
export function VisitBeacon() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || last.current === pathname) return;
    if (window.self !== window.top || new URLSearchParams(window.location.search).has("look-preview")) return;
    const first = last.current === null;
    last.current = pathname;
    const body = JSON.stringify({
      path: pathname,
      referrer: first ? document.referrer || null : window.location.origin,
      utm: first ? new URLSearchParams(window.location.search).get("utm_source") : null,
    });
    try {
      if (!navigator.sendBeacon?.("/api/visits", new Blob([body], { type: "text/plain" }))) {
        void fetch("/api/visits", { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
      }
    } catch {
      // Statistics only: never disturb the page.
    }
  }, [pathname]);

  return null;
}
