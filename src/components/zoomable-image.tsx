"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const MAX = 4;
const TAP_ZOOM = 2.5;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * A photo that zooms on its own while page zoom is off: two-finger pinch,
 * double tap (or double click) to zoom in at a point and back out, drag to
 * move a zoomed photo, mouse wheel on desktop.
 */
export function ZoomableImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef<{ x: number; y: number; vx: number; vy: number; pinch: number | null; scale: number; moved: boolean } | null>(null);
  const lastTap = useRef(0);

  /** Zooms to `scale` keeping the screen point (cx, cy) still; the photo can't leave its box. */
  const zoomAt = (scale: number, cx: number, cy: number, from = view) => {
    const el = box.current;
    const next = clamp(scale, 1, MAX);
    if (!el || next === 1) return setView({ scale: 1, x: 0, y: 0 });
    const r = el.getBoundingClientRect();
    const qx = cx - (r.left + r.width / 2);
    const qy = cy - (r.top + r.height / 2);
    const x = qx - (next * (qx - from.x)) / from.scale;
    const y = qy - (next * (qy - from.y)) / from.scale;
    const mx = (r.width * (next - 1)) / 2;
    const my = (r.height * (next - 1)) / 2;
    setView({ scale: next, x: clamp(x, -mx, mx), y: clamp(y, -my, my) });
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pointers.current.values()];
    const pinch = p.length === 2 ? Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y) : null;
    g.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, pinch, scale: view.scale, moved: p.length > 1 };
    setDragging(true);
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pointers.current.values()];
    if (p.length === 2 && s.pinch) {
      const d = Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y);
      zoomAt(s.scale * (d / s.pinch), (p[0]!.x + p[1]!.x) / 2, (p[0]!.y + p[1]!.y) / 2);
      s.moved = true;
      return;
    }
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) > 6) s.moved = true;
    const el = box.current;
    if (view.scale > 1 && el) {
      const mx = (el.clientWidth * (view.scale - 1)) / 2;
      const my = (el.clientHeight * (view.scale - 1)) / 2;
      setView({ scale: view.scale, x: clamp(s.vx + dx, -mx, mx), y: clamp(s.vy + dy, -my, my) });
    }
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const s = g.current;
    const rest = [...pointers.current.values()][0];
    if (s && rest) {
      g.current = { ...s, x: rest.x, y: rest.y, vx: view.x, vy: view.y, pinch: null };
      return;
    }
    g.current = null;
    setDragging(false);
    if (!s || s.moved) return;
    const now = Date.now();
    if (now - lastTap.current > 320) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;
    zoomAt(view.scale > 1 ? 1 : TAP_ZOOM, e.clientX, e.clientY);
  };

  return (
    <div
      ref={box}
      className="touch-none select-none overflow-hidden"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        g.current = null;
        setDragging(false);
      }}
      onWheel={(e) => zoomAt(view.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY)}
      data-testid="zoomable-image"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- builder images are plain URLs */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={className}
        style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`, transition: dragging ? "none" : "transform 0.25s ease-out" }}
      />
    </div>
  );
}
