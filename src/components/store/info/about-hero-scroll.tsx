"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * About page header, desktop only: as the page scrolls, writes the progress
 * (0 to 1) to `--about-scroll`. CSS uses it to lift the statement over the
 * photo on a glass background and to fade the photo by up to 15%. Phones,
 * tablets and reduced motion keep the static layout.
 */
export function AboutHeroScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const desktop = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!desktop.matches) {
        el.style.removeProperty("--about-scroll");
        return;
      }
      // Full effect after scrolling half the photo's height.
      const distance = el.offsetWidth * (1018 / 2400) * 0.5;
      const p = Math.min(Math.max(window.scrollY / distance, 0), 1);
      el.style.setProperty("--about-scroll", p.toFixed(3));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    desktop.addEventListener("change", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      desktop.removeEventListener("change", schedule);
    };
  }, []);
  return (
    <div ref={ref} className="about-hero-inner">
      {children}
    </div>
  );
}
