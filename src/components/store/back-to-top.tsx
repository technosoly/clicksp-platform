"use client";

import { useRef } from "react";

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Scrolls the whole page back to its very top with an eased, timed scroll
 * (longer pages take a little longer, at most 1.4 s), so it feels the same in
 * every browser. A wheel turn, touch or key press during the scroll hands
 * control back to the visitor. With reduced motion the page jumps at once.
 * When used from the keyboard, focus moves to the top of the page as well.
 */
export function BackToTop({ label }: { label: string }) {
  const frame = useRef(0);

  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const fromKeyboard = event.detail === 0;
    const start = window.scrollY;
    const focusTop = () => {
      if (!fromKeyboard) return;
      const first = document.querySelector<HTMLElement>("body a[href], body button, body [tabindex]:not([tabindex='-1'])");
      first?.focus({ preventScroll: true });
    };
    cancelAnimationFrame(frame.current);
    if (start <= 0) return focusTop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return focusTop();
    }
    const duration = Math.min(1400, Math.max(550, 350 + start * 0.12));
    const began = performance.now();
    const stop = () => {
      cancelAnimationFrame(frame.current);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
    window.addEventListener("wheel", stop, { passive: true, once: true });
    window.addEventListener("touchstart", stop, { passive: true, once: true });
    window.addEventListener("keydown", stop, { once: true });
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / duration);
      window.scrollTo({ top: Math.round(start * (1 - easeInOutCubic(t))), behavior: "instant" });
      if (t < 1) frame.current = requestAnimationFrame(step);
      else {
        stop();
        focusTop();
      }
    };
    frame.current = requestAnimationFrame(step);
  };

  return (
    <button type="button" onClick={onClick} className="back-to-top group" data-testid="back-to-top">
      <span className="back-to-top-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      </span>
      <span>{label}</span>
    </button>
  );
}
