"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

interface HintsNavigator {
  userAgentData?: { getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platformVersion?: string }> };
}

/** Phone model and real OS version from Chromium's client hints; quietly nothing elsewhere. */
async function clientHints(): Promise<{ model: string | null; osVersion: string | null }> {
  try {
    const data = await Promise.race([
      (navigator as Navigator & HintsNavigator).userAgentData?.getHighEntropyValues?.(["model", "platformVersion"]),
      new Promise<undefined>((done) => setTimeout(() => done(undefined), 300)),
    ]);
    return { model: data?.model || null, osVersion: data?.platformVersion || null };
  } catch {
    return { model: null, osVersion: null };
  }
}

/**
 * Reports each store page view for the admin Visits area: on the first page
 * with the referring site and the link's utm_source, then on every in-app
 * navigation (whose referrer is this site). It also sends the screen size,
 * the browser language and, on Chromium, the phone model, and whether the
 * page was the "not found" page. Fire-and-forget with sendBeacon, so it never
 * delays the page. Not sent from the page builder's preview frame.
 */
export function VisitBeacon({ notFound = false }: { notFound?: boolean }) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || last.current === pathname) return;
    if (window.self !== window.top || new URLSearchParams(window.location.search).has("look-preview")) return;
    const first = last.current === null;
    last.current = pathname;
    const referrer = first ? document.referrer || null : window.location.origin;
    const utm = first ? new URLSearchParams(window.location.search).get("utm_source") : null;
    void clientHints().then((hints) => {
      const body = JSON.stringify({
        path: pathname,
        referrer,
        utm,
        notFound: notFound || undefined,
        screen: `${Math.round(window.screen.width)}x${Math.round(window.screen.height)}`,
        lang: navigator.language || null,
        model: hints.model,
        osVersion: hints.osVersion,
        wd: navigator.webdriver === true || undefined,
      });
      try {
        if (!navigator.sendBeacon?.("/api/visits", new Blob([body], { type: "text/plain" }))) {
          void fetch("/api/visits", { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
        }
      } catch {
        // Statistics only: never disturb the page.
      }
    });
  }, [pathname, notFound]);

  return null;
}
