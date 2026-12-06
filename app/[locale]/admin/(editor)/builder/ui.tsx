"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

/** Small building blocks of the page builder's side panels. */

export const control = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-brand-orange";
export const area = "w-full min-w-0 rounded-lg border border-input bg-background p-2.5 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-brand-orange";
export const iconButton = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

export function Icon({ d, className = "size-4" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export const PATHS = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  desktop: "M3 4h18v12H3zM8 20h8M12 16v4",
  tablet: "M5 3h14v18H5zM11 18h2",
  mobile: "M7 3h10v18H7zM11 18h2",
  copy: "M8 8h12v12H8zM4 16V4h12",
  paste: "M9 4h6v3H9zM7 5H5v16h14V5h-2",
  duplicate: "M8 8h12v12H8zM4 16V4h12M14 11v6M11 14h6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  up: "M12 19V5M5 12l7-7 7 7",
  chevron: "m6 9 6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  eyeOff: "M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 6.6C3.9 8.3 2 12 2 12s4 6 10 6a9.6 9.6 0 0 0 4.4-1",
  layers: "m12 3 9 5-9 5-9-5zM3 13l9 5 9-5",
  elements: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  pages: "M6 3h9l4 4v14H6zM14 3v5h5",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  panelStart: "M4 4h16v16H4zM9 4v16",
  panelEnd: "M4 4h16v16H4zM15 4v16",
  drag: "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
  back: "m9 6 6 6-6 6",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
};

export function Section({ title, children, defaultOpen = true, actions }: { title: string; children: ReactNode; defaultOpen?: boolean; actions?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b last:border-b-0">
      <div className="flex items-center gap-1 px-3">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex min-h-11 flex-1 items-center justify-between gap-2 text-start text-sm font-semibold">
          {title}
          <Icon d={PATHS.chevron} className={cn("size-4 text-muted-foreground transition-transform", open ? "rotate-180" : "")} />
        </button>
        {actions}
      </div>
      {open ? (
        <div id={id} className="space-y-3 px-3 pb-4">
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function Row({ label, htmlFor, children, hint, set, onReset, resetLabel }: { label: string; htmlFor?: string; children: ReactNode; hint?: string | null; set?: boolean; onReset?: () => void; resetLabel?: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-2">
      <label htmlFor={htmlFor} className={cn("text-[13px] leading-5", set ? "font-semibold text-foreground" : "text-muted-foreground")}>
        {label}
        {hint ? <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span> : null}
      </label>
      <div className="min-w-0">{children}</div>
      {onReset ? (
        <button type="button" onClick={onReset} disabled={!set} title={resetLabel} aria-label={resetLabel} className={cn(iconButton, "size-7", !set && "invisible")}>
          <Icon d={PATHS.close} className="size-3.5" />
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

export function Toggle({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-[13px]">
      <span>{label}</span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full bg-muted-foreground/30 transition-colors peer-checked:bg-brand-orange-strong peer-focus-visible:outline-2 peer-focus-visible:outline-brand-orange after:absolute after:top-0.5 after:start-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4" />
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn("inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition-colors", value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The same field in Persian and English, one under the other. */
export function LocaleInputs({ value, onChange, multiline = false, max = 500, labels }: { value: { fa?: string; en?: string } | undefined; onChange: (v: { fa?: string; en?: string }) => void; multiline?: boolean; max?: number; labels: { fa: string; en: string } }) {
  return (
    <div className="space-y-1.5">
      {(["fa", "en"] as const).map((l) => {
        const common = {
          value: value?.[l] ?? "",
          maxLength: max,
          dir: l === "fa" ? "rtl" : "ltr",
          lang: l,
          "aria-label": labels[l],
          placeholder: labels[l],
          onChange: (e: { target: { value: string } }) => {
            const next = { ...(value ?? {}) };
            if (e.target.value) next[l] = e.target.value;
            else delete next[l];
            onChange(next);
          },
        } as const;
        return multiline ? <textarea key={l} rows={3} className={area} {...common} /> : <input key={l} className={control} {...common} />;
      })}
    </div>
  );
}
