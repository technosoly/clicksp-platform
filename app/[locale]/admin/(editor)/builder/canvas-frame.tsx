"use client";

import { useTranslations } from "next-intl";
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { FromCanvas, ToCanvas } from "@/components/builder/canvas/protocol";
import type { ToPreview } from "@/components/look/preview-protocol";
import { DEVICE_WIDTH, type Device } from "@/modules/pagebuilder/domain/style";

/**
 * The canvas: the real store page in a same-site frame at the screen size
 * being edited, scaled down to fit. The page draws the edited document
 * itself (canvas-root.tsx); this side sends it the document and the draft
 * site look, and passes on what the Super Admin does in it.
 */

export type CanvasHandle = {
  /** A palette drag over the canvas, in this window's coordinates; false when outside the frame. */
  dragAt: (clientX: number, clientY: number) => boolean;
  dragEnd: () => void;
  reveal: (id: string) => void;
};

export const CanvasFrame = forwardRef<CanvasHandle, { src: string; pageId: string; device: Device; state: ToCanvas; look: ToPreview; onMessage: (m: FromCanvas) => void }>(function CanvasFrame({ src, pageId, device, state, look, onMessage }, ref) {
  const t = useTranslations("BuilderEditor.canvas");
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  // "slow": the page is still loading after a while (slow network); "failed": it loaded but is not an editable canvas.
  const [problem, setProblem] = useState<null | "slow" | "failed">(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ state, look });
  latest.current = { state, look };
  const handler = useRef(onMessage);
  handler.current = onMessage;

  const post = (m: ToCanvas | ToPreview) => frame.current?.contentWindow?.postMessage(m, window.location.origin);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const readyRef = useRef(false);
  readyRef.current = ready;
  const loadTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setReady(false);
    setProblem(null);
    // On a slow connection the page can take long: say so (and offer a retry) but keep waiting.
    const slow = window.setTimeout(() => setProblem((p) => (readyRef.current ? null : (p ?? "slow"))), 30_000);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(loadTimer.current);
    };
  }, [src, attempt]);
  // The frame finished loading: an editable page answers within moments; one that never does is not a page this canvas can edit.
  const onLoad = () => {
    window.clearTimeout(loadTimer.current);
    loadTimer.current = window.setTimeout(() => setProblem(readyRef.current ? null : "failed"), 15_000);
  };

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as (FromCanvas | { type: "clicksp-look:ready" }) | null;
      if (!m || typeof m.type !== "string") return;
      if (m.type === "clicksp-look:ready") {
        post(latest.current.look);
        return;
      }
      if (m.type === "pb:ready") {
        if (m.docId !== pageId) return;
        setReady(true);
        setProblem(null);
        post(latest.current.state);
        post(latest.current.look);
      }
      if (m.type.startsWith("pb:")) handler.current(m as FromCanvas);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [pageId]);

  // The document and the look change as the Super Admin edits: send them on the next frame.
  useEffect(() => {
    if (!ready) return;
    const id = requestAnimationFrame(() => post(state));
    return () => cancelAnimationFrame(id);
  }, [state, ready]);
  useEffect(() => {
    if (!ready) return;
    const id = requestAnimationFrame(() => post(look));
    return () => cancelAnimationFrame(id);
  }, [look, ready]);

  const width = DEVICE_WIDTH[device];
  const pad = 20;
  const scale = size.w ? Math.min(1, (size.w - pad * 2) / width) : 1;
  const height = size.h ? (size.h - pad * 2) / scale : 800;

  useImperativeHandle(ref, () => ({
    dragAt(x, y) {
      const r = frame.current?.getBoundingClientRect();
      if (!r || !ready || x < r.left || x > r.right || y < r.top || y > r.bottom) {
        post({ type: "pb:dragend" });
        return false;
      }
      post({ type: "pb:drag", x: (x - r.left) / scale, y: (y - r.top) / scale, moving: null });
      return true;
    },
    dragEnd() {
      post({ type: "pb:dragend" });
    },
    reveal(id) {
      post({ type: "pb:reveal", id });
    },
  }));

  return (
    <div ref={box} dir="ltr" className="relative h-full min-h-0 overflow-hidden bg-[radial-gradient(circle_at_1px_1px,rgb(23_25_28/0.08)_1px,transparent_0)] [background-size:16px_16px]" data-testid="pb-canvas">
      <div
        className="absolute top-5 start-1/2 overflow-hidden rounded-xl border border-brand-charcoal/15 bg-background shadow-[0_8px_30px_rgb(0_0_0/0.12)] transition-[width] duration-200 ease-out"
        style={{ width: width * scale, height: height * scale, transform: "translateX(-50%)" }}
      >
        <iframe ref={frame} key={`${src}#${attempt}`} src={src} onLoad={onLoad} title={t("title")} className="absolute top-0 start-0 origin-top-left border-0 bg-background" style={{ width, height, transform: `scale(${scale})` }} data-testid="pb-canvas-frame" />
        {!ready ? (
          <div className="absolute inset-0 grid place-items-center bg-background/80 p-6 text-center text-sm text-muted-foreground" role="status" dir="auto">
            <div className="space-y-3">
              <p>{problem === "failed" ? t("failed") : problem === "slow" ? t("slow") : t("loading")}</p>
              {problem ? (
                <button type="button" onClick={() => setAttempt((a) => a + 1)} className="rounded-lg border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                  {t("retry")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <p className="absolute bottom-1.5 start-1/2 -translate-x-1/2 rounded-full bg-card/90 px-3 py-0.5 text-[11px] tabular-nums text-muted-foreground shadow-sm" dir="auto">
        {t("size", { width, percent: Math.round(scale * 100) })}
      </p>
    </div>
  );
});
