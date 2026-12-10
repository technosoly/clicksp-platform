"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The brand tiles' list. On touch screens (no hover) the tiles whose row is
 * crossing the middle of the screen get `data-lit`, so they glow while the
 * visitor scrolls past them, as they do on hover with a mouse. A touch on a
 * tile lights it through `:active` (the touchstart listener makes iOS Safari
 * apply `:active`).
 *
 * The tiles also come in one after another, each from its own side, when the
 * list first scrolls into view: the list gets `data-enter` (tiles hidden at
 * their start position) and then `data-enter="in"`. Without JavaScript, or
 * with reduced motion, the tiles are simply there.
 */
export function BrandTileList({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    // The entrance: only once, and only when the list is not already on screen.
    let enter: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = list.getBoundingClientRect();
      if (r.top > window.innerHeight) {
        list.dataset.enter = "";
        enter = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting)) {
              list.dataset.enter = "in";
              enter?.disconnect();
            }
          },
          { threshold: 0.2 },
        );
        enter.observe(list);
      }
    }
    const noop = () => {};
    list.addEventListener("touchstart", noop, { passive: true });
    if (!("IntersectionObserver" in window) || !window.matchMedia("(hover: none)").matches) {
      return () => {
        enter?.disconnect();
        list.removeEventListener("touchstart", noop);
      };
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
      enter?.disconnect();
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
