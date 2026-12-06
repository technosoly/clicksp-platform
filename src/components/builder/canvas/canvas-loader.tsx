"use client";

import { lazy, Suspense, type ComponentProps } from "react";

/**
 * Loads the canvas's code only when a page is opened in the builder: the
 * store pages refer to this small file, so visitors never download the
 * editing code (it is in its own chunk).
 */
const CanvasRoot = lazy(() => import("./canvas-root").then((m) => ({ default: m.CanvasRoot })));

export function CanvasLoader(props: ComponentProps<typeof CanvasRoot>) {
  return (
    <Suspense fallback={null}>
      <CanvasRoot {...props} />
    </Suspense>
  );
}
