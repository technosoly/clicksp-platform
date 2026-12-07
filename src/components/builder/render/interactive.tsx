"use client";
/* eslint-disable @next/next/no-img-element -- builder pictures are already-sized uploads served by /media */

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { Action } from "@/modules/pagebuilder/domain/document";
import { safeHref } from "@/modules/pagebuilder/domain/rich-text";
import { sendContactFormAction } from "@/modules/pagebuilder/api/form-actions";
import type { SubmitResult } from "@/modules/pagebuilder/service/forms";
import { ZoomableImage } from "@/components/zoomable-image";

/**
 * The page builder's interactive elements (client side): tabs, carousel,
 * countdown, picture viewer, contact form, the isolated custom code frame and
 * element actions. Loaded only by pages that use them.
 */

export function TabsView({ titles, panels, id }: { titles: string[]; panels: ReactNode[]; id: string }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (to: number) => {
    const next = (to + titles.length) % titles.length;
    setActive(next);
    refs.current[next]?.focus();
  };
  return (
    <div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b">
        {titles.map((title, i) => (
          <button
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={active === i}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
                move(i + ((e.key === "ArrowRight") !== rtl ? 1 : -1));
              }
            }}
            className={`-mb-px border-b-2 px-4 py-2 font-semibold transition-colors ${active === i ? "border-brand-orange-strong text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {title}
          </button>
        ))}
      </div>
      {panels.map((panel, i) => (
        <div key={i} role="tabpanel" id={`${id}-panel-${i}`} aria-labelledby={`${id}-tab-${i}`} hidden={active !== i} className="pt-4">
          {panel}
        </div>
      ))}
    </div>
  );
}

type Slide = { src: string; alt: string; caption: string; href: string | null; w?: number; h?: number };

export function CarouselView({ slides, autoplay, interval, arrows, dots }: { slides: Slide[]; autoplay: boolean; interval: number; arrows: boolean; dots: boolean }) {
  const t = useTranslations("Builder.ui");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  useEffect(() => {
    if (!autoplay || paused || count < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), interval);
    return () => window.clearInterval(timer);
  }, [autoplay, paused, count, interval]);
  if (count === 0) return null;
  const go = (i: number) => setIndex((i + count) % count);
  return (
    <div className="relative h-full w-full overflow-hidden" aria-roledescription="carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {slides.map((s, i) => {
        const img = <img src={s.src} alt={s.alt} width={s.w} height={s.h} loading={i === 0 ? "eager" : "lazy"} decoding="async" className="h-full w-full object-cover" />;
        return (
          <div key={i} className={`absolute inset-0 transition-opacity duration-500 ${i === index ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-hidden={i !== index} role="group" aria-roledescription="slide" aria-label={t("slideOf", { n: i + 1, count })}>
            {s.href ? (
              <a href={s.href} tabIndex={i === index ? 0 : -1} className="block h-full w-full">
                {img}
              </a>
            ) : (
              img
            )}
            {s.caption ? <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pt-8 pb-4 text-white">{s.caption}</p> : null}
          </div>
        );
      })}
      {arrows && count > 1 ? (
        <>
          <button type="button" onClick={() => go(index - 1)} aria-label={t("previous")} className="absolute start-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label={t("next")} className="absolute end-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6" /></svg>
          </button>
        </>
      ) : null}
      {dots && count > 1 ? (
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
          {slides.map((_, i) => (
            <button key={i} type="button" onClick={() => go(i)} aria-label={t("slideOf", { n: i + 1, count })} aria-current={i === index} className={`size-2.5 rounded-full ${i === index ? "bg-white" : "bg-white/50"}`} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

export function CountdownView({ until, expired, showSeconds, locale }: { until: string; expired: string; showSeconds: boolean; locale: "fa" | "en" }) {
  const t = useTranslations("Builder.ui");
  const end = until ? Date.parse(until) : NaN;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // The time is read only in the browser, after hydration, so server and client render the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!Number.isFinite(end)) return null;
  if (now !== null && now >= end) return <p>{expired}</p>;
  const p = parts(now === null ? 0 : end - now);
  const nf = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US", { minimumIntegerDigits: 2 });
  const units = (["days", "hours", "minutes", ...(showSeconds ? ["seconds"] : [])] as const).map((u) => ({ u, v: p[u as keyof typeof p] }));
  return (
    <div className="flex flex-wrap justify-[inherit] gap-3" role="timer" aria-live="off">
      {units.map(({ u, v }) => (
        <div key={u} className="min-w-16 rounded-lg bg-black/5 px-3 py-2 text-center">
          <div className="tabular-nums">{now === null ? "--" : nf.format(v)}</div>
          <div className="text-[0.45em] font-normal opacity-75">{t(`units.${u}`)}</div>
        </div>
      ))}
    </div>
  );
}

/** Pictures that open larger in a dialog. */
export function LightboxImages({ images, className, children }: { images: { src: string; alt: string }[]; className?: string; children: (open: (i: number) => void) => ReactNode }) {
  const t = useTranslations("Builder.ui");
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    if (index !== null && !dialog.current?.open) dialog.current?.showModal();
  }, [index]);
  const open = (i: number) => setIndex(i);
  const img = index === null ? undefined : images[index];
  return (
    <>
      {children(open)}
      <dialog ref={dialog} onClose={() => setIndex(null)} className={`m-auto max-h-[92dvh] max-w-[92vw] bg-transparent p-0 backdrop:bg-black/80 ${className ?? ""}`} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        {img ? <ZoomableImage key={index} src={img.src} alt={img.alt} className="max-h-[86dvh] max-w-[92vw] object-contain" /> : null}
        <div className="mt-2 flex justify-center gap-2">
          {images.length > 1 ? (
            <button type="button" className="rounded-full bg-white/90 px-4 py-1.5 text-sm" onClick={() => setIndex((i) => ((i ?? 0) - 1 + images.length) % images.length)}>
              {t("previous")}
            </button>
          ) : null}
          <button type="button" className="rounded-full bg-white/90 px-4 py-1.5 text-sm" onClick={() => dialog.current?.close()}>
            {t("close")}
          </button>
          {images.length > 1 ? (
            <button type="button" className="rounded-full bg-white/90 px-4 py-1.5 text-sm" onClick={() => setIndex((i) => ((i ?? 0) + 1) % images.length)}>
              {t("next")}
            </button>
          ) : null}
        </div>
      </dialog>
    </>
  );
}

type FormFieldMode = "off" | "optional" | "required";

export function ContactFormView({ pageId, nodeId, fields, submit, success, disabled }: { pageId: string | null; nodeId: string; fields: Record<"name" | "phone" | "email" | "subject" | "message", FormFieldMode>; submit: string; success: string; disabled: boolean }) {
  const t = useTranslations("Builder.ui.form");
  const action = sendContactFormAction.bind(null, pageId ?? "", nodeId);
  const [state, formAction, pending] = useActionState<SubmitResult | null, FormData>(action, null);
  if (state?.status === "ok") return <p role="status" className="rounded-lg bg-emerald-50 p-4 text-emerald-900">{success}</p>;
  const input = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base";
  return (
    <form action={formAction} className="flex flex-col gap-3" onSubmit={(e) => disabled && e.preventDefault()}>
      {/* Left empty by people (hidden); bots that fill every field are ignored. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -start-[9999px] size-px opacity-0" />
      {(["name", "phone", "email", "subject"] as const).map((f) =>
        fields[f] === "off" ? null : (
          <label key={f} className="flex flex-col gap-1 text-sm font-medium">
            <span>
              {t(f)}
              {fields[f] === "required" ? " *" : ""}
            </span>
            <input name={f} required={fields[f] === "required"} type={f === "email" ? "email" : f === "phone" ? "tel" : "text"} dir={f === "email" || f === "phone" ? "ltr" : undefined} autoComplete={f === "name" ? "name" : f === "phone" ? "tel" : f === "email" ? "email" : "off"} maxLength={f === "phone" ? 20 : 200} className={input} aria-invalid={state?.status === "invalid" && state.field === f} />
          </label>
        ),
      )}
      {fields.message === "off" ? null : (
        <label className="flex flex-col gap-1 text-sm font-medium">
          <span>
            {t("message")}
            {fields.message === "required" ? " *" : ""}
          </span>
          <textarea name="message" required={fields.message === "required"} rows={5} maxLength={4000} className={input} aria-invalid={state?.status === "invalid" && state.field === "message"} />
        </label>
      )}
      {state ? (
        <p role="alert" className="text-sm text-red-700">
          {state.status === "limited" ? t("limited") : state.field ? t("invalidField", { field: t(state.field) }) : t("failed")}
        </p>
      ) : null}
      <button type="submit" disabled={pending || disabled} className="pb-btn pb-btn-primary pb-btn-md self-start disabled:opacity-60">
        {pending ? t("sending") : submit}
      </button>
    </form>
  );
}

/**
 * Custom HTML and scripts, shown in a frame with an opaque origin (the
 * embed route answers with a CSP sandbox): the code can't reach this page,
 * its cookies or the visitor's session. The frame reports its height.
 */
export function EmbedFrame({ src, title, height }: { src: string; title: string; height: number }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [auto, setAuto] = useState(height > 0 ? height : 150);
  useEffect(() => {
    if (height > 0) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const data = e.data as { type?: unknown; h?: unknown };
      if (data?.type === "pb-embed-height" && typeof data.h === "number" && Number.isFinite(data.h)) setAuto(Math.max(0, Math.min(5000, Math.ceil(data.h))));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [height]);
  return <iframe ref={ref} src={src} title={title} loading="lazy" sandbox="allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" className="block w-full border-0" style={{ height: height > 0 ? height : auto }} />;
}

/** Element actions (scroll to, show / hide, copy, link): one listener for the page. */
export function ActionsRuntime() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-pb-action]");
      if (!el) return;
      let action: Action;
      try {
        action = JSON.parse(el.getAttribute("data-pb-action") ?? "") as Action;
      } catch {
        return;
      }
      if (action.kind === "scroll") {
        e.preventDefault();
        document.getElementById(action.target)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      } else if (action.kind === "toggle") {
        e.preventDefault();
        const target = document.getElementById(action.target);
        if (target) target.toggleAttribute("data-pb-off");
      } else if (action.kind === "copy") {
        e.preventDefault();
        void navigator.clipboard?.writeText(action.text);
      } else if (action.kind === "link") {
        const href = safeHref(action.href);
        if (!href) return;
        e.preventDefault();
        if (action.newTab) window.open(href, "_blank", "noopener,noreferrer");
        else window.location.assign(href);
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
