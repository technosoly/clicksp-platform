"use client";

import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FromPreview, ToPreview } from "@/components/look/preview-protocol";
import { DEVICE_WIDTH, type Device } from "@/modules/appearance/domain/registry";

/**
 * The live preview: the real page of the store in a same-site frame at the
 * device's width, scaled down to fit. Everything the editor changes is sent
 * to the page in it at once (postMessage, this origin only).
 */
export function PreviewFrame({ src, device, message, onReady, onPick }: { src: string | null; device: Device; message: ToPreview; onReady: (path: string) => void; onPick: (key: string) => void }) {
  const t = useTranslations("AdminAppearance.preview");
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(message);
  latest.current = message;
  const handlers = useRef({ onReady, onPick });
  handlers.current = { onReady, onPick };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setReady(false);
    setLoading(true);
  }, [src]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const data = e.data as FromPreview | null;
      if (data?.type === "clicksp-look:ready" && typeof data.path === "string") {
        setReady(true);
        setLoading(false);
        handlers.current.onReady(data.path);
        frame.current?.contentWindow?.postMessage(latest.current, window.location.origin);
      } else if (data?.type === "clicksp-look:pick" && typeof data.key === "string") {
        handlers.current.onPick(data.key);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [message, ready]);

  const width = DEVICE_WIDTH[device];
  const pad = 24;
  const scale = size.w ? Math.min(1, (size.w - pad * 2) / width) : 1;
  const height = size.h ? (size.h - pad * 2) / scale : 800;

  return (
    <div ref={box} dir="ltr" className="relative h-full min-h-0 overflow-hidden bg-[radial-gradient(circle_at_1px_1px,rgb(23_25_28/0.08)_1px,transparent_0)] [background-size:16px_16px]" data-testid="look-preview">
      {src ? (
        <div
          className="absolute top-6 start-1/2 overflow-hidden rounded-xl border border-brand-charcoal/15 bg-background shadow-[0_8px_30px_rgb(0_0_0/0.12)] transition-[width] duration-200 ease-out"
          style={{ width: width * scale, height: height * scale, transform: "translateX(-50%)" }}
        >
          <iframe
            key={src}
            ref={frame}
            src={src}
            title={t("title")}
            className="absolute top-0 start-0 origin-top-left border-0 bg-background"
            style={{ width, height, transform: `scale(${scale})` }}
            data-testid="look-preview-frame"
          />
          {loading ? (
            <div className="absolute inset-0 grid place-items-center bg-background/70 text-sm text-muted-foreground" role="status">
              {t("loading")}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground" dir="auto">
          {t("noSample")}
        </p>
      )}
      <p className="absolute bottom-2 start-1/2 -translate-x-1/2 rounded-full bg-card/90 px-3 py-1 text-[11px] tabular-nums text-muted-foreground shadow-sm" dir="auto">
        {t("size", { width, percent: Math.round(scale * 100) })}
      </p>
    </div>
  );
}
