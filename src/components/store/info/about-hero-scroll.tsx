"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * About page scroll motion, desktop only (1024 px and wider, reduced motion off).
 *
 * 1. The photo pins to the top of the screen while the statement, which starts
 *    below it, rises over it at scroll speed until it sits in the photo's
 *    middle. A glass panel fades in behind it and the photo fades by up to 15%.
 * 2. Then photo and statement leave together with the page. The promise cards
 *    follow right under the photo, each lifting into place as it comes in.
 *
 * Positions come from the measured photo and statement, written as CSS
 * variables on the wrapper; the motion itself is CSS (globals.css, "About page").
 * Without this (phones, tablets, reduced motion, before hydration) the page
 * keeps its static layout.
 */
export function AboutHeroScroll({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    const track = el?.querySelector<HTMLElement>(".about-hero-inner");
    const statement = el?.querySelector<HTMLElement>(".about-statement");
    const cards = el?.querySelector<HTMLElement>(".about-values");
    if (!el || !track || !statement || !cards) return;
    const desktop = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let travel = 1;

    const measure = () => {
      if (!desktop.matches) {
        delete el.dataset.motion;
        for (const name of ["--about-travel", "--about-scroll", "--about-cards"]) el.style.removeProperty(name);
        return false;
      }
      el.dataset.motion = "on";
      const photoH = track.offsetWidth * (1018 / 2400);
      const gap = parseFloat(getComputedStyle(statement).marginTop) || 0;
      // From just under the photo to its middle; the pin lasts exactly this long,
      // so the statement moves at scroll speed and never jumps.
      travel = Math.max(1, photoH / 2 + gap + statement.offsetHeight / 2);
      el.style.setProperty("--about-travel", `${travel}px`);
      return true;
    };

    const update = () => {
      frame = 0;
      if (!el.dataset.motion) return;
      const p = Math.min(Math.max(-track.getBoundingClientRect().top / travel, 0), 1);
      el.style.setProperty("--about-scroll", p.toFixed(4));
      // Cards: 0 while below the screen, 1 once their top reaches the screen's middle.
      const vh = window.innerHeight;
      const top = cards.getBoundingClientRect().top;
      const q = Math.min(Math.max((vh - top) / (vh / 2), 0), 1);
      el.style.setProperty("--about-cards", q.toFixed(4));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const remeasure = () => {
      if (measure()) schedule();
    };

    remeasure();
    const resize = new ResizeObserver(remeasure);
    resize.observe(track);
    resize.observe(statement);
    window.addEventListener("scroll", schedule, { passive: true });
    desktop.addEventListener("change", remeasure);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      desktop.removeEventListener("change", remeasure);
    };
  }, []);
  return (
    <div ref={root} className="about-motion">
      {children}
    </div>
  );
}
