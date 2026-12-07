"use client";

import { useEffect } from "react";

/**
 * iOS Safari ignores `user-scalable=no`, so its page pinch zoom is stopped
 * here through Safari's own gesture events. Photo viewers are untouched:
 * they zoom the photo with pointer events, which these don't affect.
 */
export function NoPageZoom() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const events = ["gesturestart", "gesturechange", "gestureend"] as const;
    for (const name of events) document.addEventListener(name, stop, { passive: false });
    return () => {
      for (const name of events) document.removeEventListener(name, stop);
    };
  }, []);
  return null;
}
