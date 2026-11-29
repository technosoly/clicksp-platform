"use client";

import { useRef, useState, type ReactNode } from "react";

/** Phone header: a search icon that shows the search box under the header and focuses it. */
export function SearchToggle({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = () => {
    setOpen((v) => !v);
    if (!open) requestAnimationFrame(() => box.current?.querySelector("input")?.focus());
  };
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={label}
        className="inline-flex size-10 items-center justify-center rounded-md hover:bg-accent aria-expanded:bg-accent"
        data-testid="mobile-search-toggle"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>
      <div ref={box} hidden={!open} className="absolute inset-x-0 top-full z-30 border-b bg-background px-4 py-2 shadow-md">
        {children}
      </div>
    </>
  );
}
