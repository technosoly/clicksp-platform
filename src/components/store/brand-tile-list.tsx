"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The brand tiles' list. On touch screens (no hover) the tiles whose row is
 * crossing the middle of the screen get `data-lit`, so they glow while the
 * visitor scrolls past them, as they do on hover with a mouse. A touch on a
 * tile lights it through `:active` (the touchstart listener makes iOS Safari
 * apply `:active`). Nothing runs on devices with a mouse.
 */
export function BrandTileList({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const noop = () => {};
    list.addEventListener("touchstart", noop, { passive: true });
    if (!("IntersectionObserver" in window) || !window.matchMedia("(hover: none)").matches) {
      return () => list.removeEventListener("touchstart", noop);
    }
    // A thin band across the middle of the viewport: a tile is lit while it overlaps the band.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) (e.target as HTMLElement).dataset.lit = "";
          else delete (e.target as HTMLElement).dataset.lit;
        }
      },
      { rootMargin: "-49% 0px -49% 0px" },
    );
    const tiles = Array.from(list.children) as HTMLElement[];
    tiles.forEach((tile) => observer.observe(tile));
    return () => {
      observer.disconnect();
      tiles.forEach((tile) => delete tile.dataset.lit);
      list.removeEventListener("touchstart", noop);
    };
  }, []);

  return (
    <ul ref={ref} dir="ltr" className={className} data-testid="home-brands">
      {children}
    </ul>
  );
}
