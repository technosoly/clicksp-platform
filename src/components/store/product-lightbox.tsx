"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";
import { mediaUrl, pickRendition, srcSet, type Rendition } from "@/modules/media/domain/image-rules";
import { arrowButton, ChevronEnd, ChevronStart } from "./gallery-controls";

type Photo = { id: string; renditions: Rendition[]; alt: string };

const MIN = 1;
const MAX = 4;
/** Zoom of a click or double tap on the photo. */
const CLICK_ZOOM = 2.5;
/** A pointer that moved less than this (px) between down and up is a click, not a drag. */
const CLICK_SLOP = 6;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Full-screen photo viewer with zoom, in a native modal <dialog> (focus stays
 * inside, Esc closes). Zoom with a click or double tap at a point, the
 * + / − buttons, the mouse wheel, or two fingers; drag to move a zoomed
 * photo. Arrows, swipes and the arrow keys follow the reading direction.
 * Loads the largest rendition of the shown photo only.
 */
export function ProductLightbox({ images, start, title, onClose }: { images: Photo[]; start: number; title: string; onClose: (shownId: string) => void }) {
  const t = useTranslations("Shop");
  const locale = useLocale() === "en" ? "en" : "fa";
  const rtl = locale === "fa";
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const [index, setIndex] = useState(start);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  /** A finger or the mouse is moving the photo: follow it without easing. */
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; viewX: number; viewY: number; pinch: number | null; pinchScale: number; moved: boolean } | null>(null);
  const lastTap = useRef(0);
  const current = images[index] ?? images[0]!;
  const big = pickRendition(current.renditions, 2000);

  /** Keeps the zoomed photo covering the stage: it can't be dragged off screen. */
  const bounded = useCallback((scale: number, x: number, y: number) => {
    const s = stage.current;
    const img = photo.current;
    if (!s || !img || scale <= 1) return { scale: Math.max(scale, 1), x: 0, y: 0 };
    const maxX = Math.max(0, (img.offsetWidth * scale - s.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * scale - s.clientHeight) / 2);
    return { scale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  }, []);

  /** Zooms to `scale` keeping the screen point (clientX, clientY) still. */
  const zoomAt = useCallback(
    (scale: number, clientX?: number, clientY?: number) => {
      setView((v) => {
        const next = clamp(scale, MIN, MAX);
        const s = stage.current;
        if (!s || clientX === undefined || clientY === undefined) return bounded(next, (v.x * next) / v.scale, (v.y * next) / v.scale);
        const r = s.getBoundingClientRect();
        const qx = clientX - (r.left + r.width / 2);
        const qy = clientY - (r.top + r.height / 2);
        const px = (qx - v.x) / v.scale;
        const py = (qy - v.y) / v.scale;
        return bounded(next, qx - next * px, qy - next * py);
      });
    },
    [bounded],
  );

  const go = useCallback(
    (step: number) => {
      setIndex((i) => (i + step + images.length) % images.length);
      setView({ scale: 1, x: 0, y: 0 });
    },
    [images.length],
  );

  const close = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    if (!d.open) d.showModal();
    return () => {
      document.documentElement.style.overflow = before;
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      // In Persian the next photo is to the left.
      const forward = (e.key === "ArrowLeft") === rtl;
      go(forward ? 1 : -1);
    } else if (e.key === "+" || e.key === "=") zoomAt(view.scale + 0.5);
    else if (e.key === "-") zoomAt(view.scale - 0.5);
  };

  const onWheel = (e: WheelEvent) => {
    zoomAt(view.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const pinch = pts.length === 2 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : null;
    gesture.current = { startX: e.clientX, startY: e.clientY, viewX: view.x, viewY: view.y, pinch, pinchScale: view.scale, moved: pts.length > 1 };
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && g.pinch) {
      const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      zoomAt(g.pinchScale * (dist / g.pinch), (pts[0]!.x + pts[1]!.x) / 2, (pts[0]!.y + pts[1]!.y) / 2);
      g.moved = true;
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > CLICK_SLOP) g.moved = true;
    if (view.scale > 1) setView((v) => bounded(v.scale, g.viewX + dx, g.viewY + dy));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    const rest = [...pointers.current.values()][0];
    if (rest) {
      // One finger of a pinch lifted: the other carries on moving the photo from here.
      gesture.current = { ...g, startX: rest.x, startY: rest.y, viewX: view.x, viewY: view.y, pinch: null };
      return;
    }
    gesture.current = null;
    setDragging(false);
    const dx = e.clientX - g.startX;
    if (!g.moved) {
      // A click (mouse) or a double tap (touch) zooms in at that point, or back out.
      const now = Date.now();
      const isTap = e.pointerType !== "mouse";
      if (isTap && now - lastTap.current > 320) {
        lastTap.current = now;
        return;
      }
      lastTap.current = 0;
      zoomAt(view.scale > 1 ? 1 : CLICK_ZOOM, e.clientX, e.clientY);
      return;
    }
    // Not zoomed: a horizontal swipe changes the photo.
    if (view.scale === 1 && images.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - g.startY)) {
      go((rtl ? dx > 0 : dx < 0) ? 1 : -1);
    }
  };

  const tool = "flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-all duration-200 hover:bg-brand-orange-strong hover:shadow-lg hover:shadow-brand-orange/30 active:scale-90 disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";
  const icon = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.25, strokeLinecap: "round", className: "size-5" } as const;

  return (
    <dialog
      ref={dialog}
      onClose={() => onClose(current.id)}
      onKeyDown={onKeyDown}
      aria-label={t("lightboxTitle", { title })}
      className="fixed inset-0 m-0 h-dvh border-0 max-h-none w-screen max-w-none animate-[lightbox-in_0.2s_ease-out] overflow-hidden bg-brand-charcoal/95 p-0 text-white backdrop:bg-black/60"
      data-testid="product-lightbox"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 p-3">
          <span className="rounded-full bg-white/10 px-3 py-1 text-sm tabular-nums" data-testid="lightbox-counter">
            {t("galleryCount", { n: formatCount(index + 1, locale), total: formatCount(images.length, locale) })}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => zoomAt(view.scale - 0.75)} disabled={view.scale <= MIN} aria-label={t("zoomOut")} title={t("zoomOut")} className={tool} data-testid="lightbox-zoom-out">
              <svg aria-hidden="true" {...icon}>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m20 20-4.2-4.2M8.5 11h5" />
              </svg>
            </button>
            <button type="button" onClick={() => zoomAt(view.scale + 0.75)} disabled={view.scale >= MAX} aria-label={t("zoomIn")} title={t("zoomIn")} className={tool} data-testid="lightbox-zoom-in">
              <svg aria-hidden="true" {...icon}>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m20 20-4.2-4.2M11 8.5v5M8.5 11h5" />
              </svg>
            </button>
            <button type="button" onClick={close} aria-label={t("lightboxClose")} title={t("lightboxClose")} className={cn(tool, "ms-2 bg-white/15")} autoFocus data-testid="lightbox-close">
              <svg aria-hidden="true" {...icon}>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </div>

        <div
          ref={stage}
          className={cn("relative min-h-0 flex-1 touch-none select-none overflow-hidden", view.scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={(e) => {
            pointers.current.delete(e.pointerId);
            gesture.current = null;
            setDragging(false);
          }}
        >
          {big ? (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP renditions
            <img
              ref={photo}
              key={current.id}
              src={mediaUrl(big.key)}
              srcSet={srcSet(current.renditions)}
              sizes="100vw"
              width={big.width}
              height={big.height}
              alt={current.alt || title}
              draggable={false}
              className="absolute inset-0 m-auto max-h-full max-w-full animate-[gallery-in_0.3s_ease-out] object-contain will-change-transform"
              style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`, transition: dragging ? "none" : "transform 0.25s ease-out" }}
              data-testid="lightbox-photo"
            />
          ) : null}
          {images.length > 1 ? (
            <>
              <button type="button" onClick={() => go(-1)} aria-label={t("galleryPrevious")} className={cn(arrowButton, "absolute start-3 top-1/2 size-12 -translate-y-1/2")} data-testid="lightbox-previous">
                <ChevronStart className="size-6" />
              </button>
              <button type="button" onClick={() => go(1)} aria-label={t("galleryNext")} className={cn(arrowButton, "absolute end-3 top-1/2 size-12 -translate-y-1/2")} data-testid="lightbox-next">
                <ChevronEnd className="size-6" />
              </button>
            </>
          ) : null}
        </div>

        <p className="px-4 pt-2 text-center text-xs text-white/60">{t("zoomHint")}</p>
        {images.length > 1 ? (
          <ul className="flex justify-center gap-2 overflow-x-auto p-3" aria-label={t("galleryThumbnails")}>
            {images.map((item, i) => {
              const thumb = pickRendition(item.renditions, 160);
              return (
                <li key={item.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIndex(i);
                      setView({ scale: 1, x: 0, y: 0 });
                    }}
                    aria-label={t("galleryPhoto", { n: i + 1 })}
                    aria-current={i === index}
                    className={cn("block size-14 overflow-hidden rounded-lg border-2 transition-all duration-200 active:scale-95", i === index ? "border-brand-orange" : "border-transparent opacity-60 hover:opacity-100")}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP renditions
                      <img src={mediaUrl(thumb.key)} alt="" width={thumb.width} height={thumb.height} loading="lazy" decoding="async" className="size-full object-cover" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </dialog>
  );
}
