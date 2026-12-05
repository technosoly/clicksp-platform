"use client";

import { useEffect } from "react";
import { LOOK_PREVIEW_PARAM } from "./preview-protocol";

/**
 * Loads the preview script only inside the page appearance editor's frame
 * (a page of this site, opened with ?look-preview=1 inside a frame). For
 * visitors this is one check on load and no extra download.
 */
export function LookPreviewBridge() {
  useEffect(() => {
    if (window.parent === window || new URLSearchParams(window.location.search).get(LOOK_PREVIEW_PARAM) !== "1") return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("./preview-bridge").then((m) => {
      if (!cancelled) stop = m.startPreviewBridge();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}
