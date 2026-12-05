"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import { ALIGNS, SHADOWS, WEIGHTS, type Style, type StyleProp } from "@/modules/appearance/domain/document";
import { DEVICES, type Device } from "@/modules/appearance/domain/registry";
import { cn } from "@/lib/utils/cn";

/**
 * Style controls for one element on one screen size. A value set on a
 * larger size shows as the field's hint ("from desktop"), so it is clear
 * what the element looks like before anything is changed here.
 */

type Values = Partial<Record<Device, Style>>;

const control = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-brand-orange";

/** The value a smaller size inherits: the nearest larger size that sets it. */
export function inherited<P extends StyleProp>(values: Values, device: Device, prop: P): { value: Style[P]; from: Device } | null {
  const order = DEVICES.slice(0, DEVICES.indexOf(device));
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const d = order[i]!;
    const v = values[d]?.[prop];
    if (v !== undefined) return { value: v, from: d };
  }
  return null;
}

function Row({ label, htmlFor, set, onReset, hint, children }: { label: string; htmlFor?: string; set: boolean; onReset: () => void; hint?: string | null; children: ReactNode }) {
  const t = useTranslations("AdminAppearance.style");
  return (
    <div className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-2">
      <label htmlFor={htmlFor} className={cn("text-[13px] leading-5", set ? "font-semibold text-foreground" : "text-muted-foreground")}>
        {label}
        {hint ? <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span> : null}
      </label>
      <div className="min-w-0">{children}</div>
      <button
        type="button"
        onClick={onReset}
        disabled={!set}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:invisible"
        aria-label={t("resetValue", { name: label })}
        title={t("resetValue", { name: label })}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
        </svg>
      </button>
    </div>
  );
}

function ColorInput({ id, value, placeholder, onChange, label }: { id: string; value: string | undefined; placeholder: string | undefined; onChange: (v: string | undefined) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value ?? "";
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        aria-label={label}
        value={(value ?? placeholder ?? "#000000").slice(0, 7)}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-1"
      />
      <input
        id={id}
        dir="ltr"
        value={shown}
        placeholder={placeholder ?? "#rrggbb"}
        onChange={(e) => {
          const v = e.target.value.trim();
          setDraft(v);
          if (v === "") onChange(undefined);
          else if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) onChange(v.toLowerCase());
        }}
        onBlur={() => setDraft(null)}
        className={cn(control, "font-mono")}
        spellCheck={false}
      />
    </div>
  );
}

function NumberInput({ id, value, placeholder, min, max, step = 1, unit, onChange }: { id: string; value: number | undefined; placeholder?: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number | undefined) => void }) {
  return (
    <div className="relative">
      <input
        id={id}
        type="number"
        dir="ltr"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        placeholder={placeholder === undefined ? "" : String(placeholder)}
        onChange={(e) => {
          if (e.target.value === "") return onChange(undefined);
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, step < 1 ? Math.round(n * 100) / 100 : Math.round(n))));
        }}
        className={cn(control, unit && "pe-9")}
      />
      {unit ? <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-xs text-muted-foreground">{unit}</span> : null}
    </div>
  );
}

export function StyleControls({ values, device, movable, onChange }: { values: Values; device: Device; movable: boolean; onChange: (next: Style) => void }) {
  const t = useTranslations("AdminAppearance.style");
  const td = useTranslations("AdminAppearance.devices");
  const uid = useId();
  const own = values[device] ?? {};
  const set = <P extends StyleProp>(prop: P, value: Style[P] | undefined) => {
    const next: Style = { ...own };
    if (value === undefined) delete next[prop];
    else next[prop] = value;
    onChange(next);
  };
  const hintOf = (prop: StyleProp) => {
    if (own[prop] !== undefined) return null;
    const inh = inherited(values, device, prop);
    return inh ? t("fromDevice", { device: td(inh.from) }) : null;
  };
  const inh = <P extends StyleProp>(prop: P) => inherited(values, device, prop)?.value;

  const num = (prop: "fontSize" | "paddingBlock" | "paddingInline" | "marginBlock" | "gap" | "radius" | "borderWidth" | "width" | "maxWidth" | "height", min: number, max: number) => (
    <Row label={t(`props.${prop}`)} htmlFor={`${uid}-${prop}`} set={own[prop] !== undefined} onReset={() => set(prop, undefined)} hint={hintOf(prop)}>
      <NumberInput id={`${uid}-${prop}`} value={own[prop]} placeholder={inh(prop)} min={min} max={max} unit="px" onChange={(v) => set(prop, v)} />
    </Row>
  );
  const color = (prop: "color" | "background" | "borderColor") => (
    <Row label={t(`props.${prop}`)} htmlFor={`${uid}-${prop}`} set={own[prop] !== undefined} onReset={() => set(prop, undefined)} hint={hintOf(prop)}>
      <ColorInput id={`${uid}-${prop}`} label={t(`props.${prop}`)} value={own[prop]} placeholder={inh(prop)} onChange={(v) => set(prop, v)} />
    </Row>
  );
  const hiddenNow = own.hidden ?? inh("hidden") ?? false;

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-muted-foreground">{t("groups.visibility")}</h3>
        <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border bg-background px-3 text-sm">
          <span>{t("showOn", { device: td(device) })}</span>
          <input
            type="checkbox"
            role="switch"
            checked={!hiddenNow}
            onChange={(e) => set("hidden", !e.target.checked)}
            className="size-4 accent-brand-orange-strong"
            data-testid="look-style-visible"
          />
        </label>
        {own.hidden !== undefined ? (
          <button type="button" onClick={() => set("hidden", undefined)} className="text-xs text-brand-orange-strong underline-offset-4 hover:underline">
            {t("visibilityFollow")}
          </button>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-muted-foreground">{t("groups.text")}</h3>
        {color("color")}
        {num("fontSize", 8, 96)}
        <Row label={t("props.fontWeight")} htmlFor={`${uid}-fontWeight`} set={own.fontWeight !== undefined} onReset={() => set("fontWeight", undefined)} hint={hintOf("fontWeight")}>
          <select id={`${uid}-fontWeight`} value={own.fontWeight ?? ""} onChange={(e) => set("fontWeight", e.target.value ? Number(e.target.value) : undefined)} className={control}>
            <option value="">{inh("fontWeight") ? t(`weights.${inh("fontWeight")}`) : t("unchanged")}</option>
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {t(`weights.${w}`)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t("props.lineHeight")} htmlFor={`${uid}-lineHeight`} set={own.lineHeight !== undefined} onReset={() => set("lineHeight", undefined)} hint={hintOf("lineHeight")}>
          <NumberInput id={`${uid}-lineHeight`} value={own.lineHeight} placeholder={inh("lineHeight")} min={1} max={3} step={0.05} onChange={(v) => set("lineHeight", v)} />
        </Row>
        <Row label={t("props.textAlign")} set={own.textAlign !== undefined} onReset={() => set("textAlign", undefined)} hint={hintOf("textAlign")}>
          <div role="radiogroup" aria-label={t("props.textAlign")} className="grid grid-cols-3 gap-1 rounded-lg border bg-muted p-0.5">
            {ALIGNS.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={own.textAlign === a}
                onClick={() => set("textAlign", a)}
                className={cn("h-8 rounded-md text-xs transition-colors", own.textAlign === a ? "bg-card font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {t(`aligns.${a}`)}
              </button>
            ))}
          </div>
        </Row>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-muted-foreground">{t("groups.box")}</h3>
        {color("background")}
        {num("paddingBlock", 0, 200)}
        {num("paddingInline", 0, 200)}
        {num("marginBlock", -100, 200)}
        {num("gap", 0, 120)}
        {num("radius", 0, 100)}
        {num("borderWidth", 0, 12)}
        {color("borderColor")}
        <Row label={t("props.shadow")} htmlFor={`${uid}-shadow`} set={own.shadow !== undefined} onReset={() => set("shadow", undefined)} hint={hintOf("shadow")}>
          <select id={`${uid}-shadow`} value={own.shadow ?? ""} onChange={(e) => set("shadow", (e.target.value || undefined) as Style["shadow"])} className={control}>
            <option value="">{t("unchanged")}</option>
            {(Object.keys(SHADOWS) as (keyof typeof SHADOWS)[]).map((s) => (
              <option key={s} value={s}>
                {t(`shadows.${s}`)}
              </option>
            ))}
          </select>
        </Row>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-muted-foreground">{t("groups.size")}</h3>
        {num("width", 0, 2000)}
        {num("maxWidth", 0, 2000)}
        {num("height", 0, 1000)}
        <Row label={t("props.opacity")} htmlFor={`${uid}-opacity`} set={own.opacity !== undefined} onReset={() => set("opacity", undefined)} hint={hintOf("opacity")}>
          <div className="flex items-center gap-2">
            <input id={`${uid}-opacity`} type="range" min={0} max={1} step={0.05} value={own.opacity ?? inh("opacity") ?? 1} onChange={(e) => set("opacity", Number(e.target.value))} className="w-full accent-brand-orange-strong" />
            <span className="w-10 text-end text-xs tabular-nums text-muted-foreground" dir="ltr">
              {Math.round((own.opacity ?? inh("opacity") ?? 1) * 100)}%
            </span>
          </div>
        </Row>
        {movable ? (
          <Row label={t("props.order")} htmlFor={`${uid}-order`} set={own.order !== undefined} onReset={() => set("order", undefined)} hint={hintOf("order") ?? t("orderHint")}>
            <NumberInput id={`${uid}-order`} value={own.order} placeholder={inh("order")} min={-20} max={20} onChange={(v) => set("order", v)} />
          </Row>
        ) : null}
      </section>
    </div>
  );
}
