"use client";

import { useEffect, useRef, useState } from "react";
import { SCROLL_HERO } from "./scroll-hero-frames";

type FrameSet = { dir: "d" | "m"; count: number };

const DESKTOP: FrameSet = { dir: "d", count: SCROLL_HERO.desktop.count };
const MOBILE: FrameSet = { dir: "m", count: SCROLL_HERO.mobile.count };
/** The video finishes at this share of the scroll, so the last frame holds under the second text. */
const FRAMES_END = 0.82;
/** The second text replaces the first from this share of the scroll. */
const STEP_B = 0.45;
const PARALLEL = 4;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Coarse frames first (every 8th, then every 4th, ...), so scrubbing works
 * early and fills in as the rest arrive.
 */
function loadOrder(count: number): number[] {
  const seen = new Set<number>();
  for (const step of [8, 4, 2, 1]) {
    for (let i = 0; i < count; i += step) seen.add(i);
    seen.add(count - 1);
  }
  return [...seen];
}

/**
 * The scroll hero's client island: a canvas over the poster picture. It loads
 * the frames after the page has finished loading and draws the one that
 * matches the scroll position. It also sets on the section: --scroll-hero-p
 * (scroll progress 0..1), data-phase (which text shows), data-moved (hide the
 * scroll hint) and data-ready (hide the poster once the canvas has a frame).
 * With reduced motion or Save-Data it does nothing but mark the section static.
 */
export function ScrollHeroPlayer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [set, setSet] = useState<FrameSet | null>(null);

  // Pick the frame set, or stay static.
  useEffect(() => {
    const section = canvas.current?.closest<HTMLElement>("[data-scroll-hero]");
    if (!section) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wide = window.matchMedia(SCROLL_HERO.desktopMedia);
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const update = () => {
      const off = reduced.matches || saveData;
      section.toggleAttribute("data-static", off);
      setSet(off ? null : wide.matches ? DESKTOP : MOBILE);
    };
    update();
    reduced.addEventListener("change", update);
    wide.addEventListener("change", update);
    return () => {
      reduced.removeEventListener("change", update);
      wide.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const section = el?.closest<HTMLElement>("[data-scroll-hero]");
    const stage = section?.firstElementChild as HTMLElement | null | undefined;
    const ctx = el?.getContext("2d");
    if (!set || !el || !section || !stage || !ctx) return;

    const frames: (HTMLImageElement | undefined)[] = new Array(set.count);
    let target = 0;
    let drawn: HTMLImageElement | undefined;
    let raf = 0;
    let stopped = false;
    section.removeAttribute("data-ready");

    /** The loaded frame nearest to the one asked for. */
    const nearest = (i: number) => {
      for (let d = 0; d < set.count; d++) {
        const f = frames[i - d] ?? frames[i + d];
        if (f) return f;
      }
      return undefined;
    };

    const draw = (force = false) => {
      const img = nearest(target);
      if (!img || (img === drawn && !force)) return;
      const { width: cw, height: ch } = el;
      const scale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
      drawn = img;
      section.setAttribute("data-ready", "");
    };

    // Below a sticky header (phones), the stage pins under it.
    const header = document.querySelector<HTMLElement>("body header");
    let top = 0;

    const resize = () => {
      top = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      section.style.setProperty("--scroll-hero-top", `${top}px`);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const box = el.getBoundingClientRect();
      el.width = Math.round(box.width * dpr);
      el.height = Math.round(box.height * dpr);
      update();
      draw(true);
    };

    const update = () => {
      raf = 0;
      // 0 at the top of the page (so the first scroll already moves the video),
      // 1 where the pinned stage lets go.
      const pin = parseFloat(getComputedStyle(stage).top) || 0;
      const end = section.getBoundingClientRect().top + window.scrollY - pin + section.offsetHeight - stage.offsetHeight;
      const p = end > 0 ? clamp(window.scrollY / end) : 0;
      section.style.setProperty("--scroll-hero-p", p.toFixed(4));
      section.dataset.phase = p < STEP_B ? "a" : "b";
      section.toggleAttribute("data-moved", p > 0.02);
      target = Math.round(clamp(p / FRAMES_END) * (set.count - 1));
      draw();
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    // Load the frames after the page itself, a few at a time.
    const queue = loadOrder(set.count);
    const next = () => {
      const i = queue.shift();
      if (i === undefined || stopped) return;
      const img = new Image();
      img.decoding = "async";
      img.src = `${SCROLL_HERO.base}/${set.dir}/${String(i + 1).padStart(3, "0")}.webp`;
      img
        .decode()
        .then(() => {
          if (stopped) return;
          frames[i] = img;
          draw();
        })
        .catch(() => {})
        .finally(next);
    };
    const start = () => {
      if (stopped) return;
      for (let k = 0; k < PARALLEL; k++) next();
    };
    let idle = 0;
    const schedule = () => {
      idle = typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 200);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });

    const observer = new ResizeObserver(resize);
    observer.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    resize();

    return () => {
      stopped = true;
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("load", schedule);
      if (raf) cancelAnimationFrame(raf);
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
      window.clearTimeout(idle);
    };
  }, [set]);

  return <canvas ref={canvas} className="scroll-hero-canvas" aria-hidden />;
}
