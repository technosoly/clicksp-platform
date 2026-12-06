"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { TOKENS } from "@/modules/appearance/domain/registry";
import { DEVICES, FONTS, SHADOW_PRESETS, Style, WEIGHTS, type Device, type HoverStyle, type Responsive, type StyleProp } from "@/modules/pagebuilder/domain/style";
import { cn } from "@/lib/utils/cn";
import { ColorInput } from "./fields";
import { control, Row, Section } from "./ui";

/**
 * Style settings of an element for the screen size being edited. Desktop
 * values apply everywhere; tablet and phone values override them below their
 * breakpoints. A value set on a larger screen shows as the field's
 * placeholder and hint, so it is clear what is inherited.
 */

type Kind = "length" | "box" | "enum" | "number" | "color" | "font" | "weight" | "image" | "shadow" | "gradient" | "filter";
type Spec = { prop: StyleProp; kind: Kind; options?: readonly string[]; min?: number; max?: number; step?: number };

const enumOf = (p: StyleProp) => (Style.shape[p].unwrap() as unknown as { options: readonly string[] }).options;
const E = (prop: StyleProp): Spec => ({ prop, kind: "enum", options: enumOf(prop) });
const L = (prop: StyleProp): Spec => ({ prop, kind: "length" });
const N = (prop: StyleProp, min: number, max: number, step = 1): Spec => ({ prop, kind: "number", min, max, step });

export const STYLE_GROUPS: { key: "typography" | "spacing" | "size" | "layout" | "background" | "border" | "effects"; props: Spec[] }[] = [
  {
    key: "typography",
    props: [{ prop: "fontFamily", kind: "font" }, L("fontSize"), { prop: "fontWeight", kind: "weight" }, { prop: "color", kind: "color" }, N("lineHeight", 0.5, 4, 0.05), N("letterSpacing", -10, 40, 0.1), E("textAlign"), E("textTransform"), E("fontStyle"), E("textDecoration")],
  },
  { key: "spacing", props: [{ prop: "padding", kind: "box" }, { prop: "margin", kind: "box" }, L("gap")] },
  { key: "size", props: [L("width"), L("height"), L("minWidth"), L("maxWidth"), L("minHeight"), L("maxHeight"), E("aspectRatio"), E("objectFit")] },
  {
    key: "layout",
    props: [E("display"), E("flexDirection"), E("flexWrap"), E("justifyContent"), E("alignItems"), E("alignSelf"), N("gridColumns", 1, 12), N("gridRows", 1, 12), N("gridSpan", 1, 12), N("flexGrow", 0, 10), N("order", -20, 20), E("position"), { prop: "inset", kind: "box" }, N("zIndex", -10, 9999), E("overflow")],
  },
  { key: "background", props: [{ prop: "background", kind: "color" }, { prop: "gradient", kind: "gradient" }, { prop: "backgroundImage", kind: "image" }, E("backgroundSize"), E("backgroundPosition"), E("backgroundRepeat"), E("backgroundAttachment")] },
  { key: "border", props: [{ prop: "borderWidth", kind: "box" }, E("borderStyle"), { prop: "borderColor", kind: "color" }, { prop: "radius", kind: "box" }] },
  { key: "effects", props: [{ prop: "shadow", kind: "shadow" }, N("opacity", 0, 1, 0.05), { prop: "filter", kind: "filter" }, N("transition", 0, 3000, 50), E("cursor")] },
];

const LENGTH = /^(?:auto|0|-?\d{1,4}(?:\.\d{1,2})?(?:px|%|em|rem|vw|vh))$/;
/** "12" means 12px. */
const asLength = (v: string) => (/^-?\d{1,4}(?:\.\d{1,2})?$/.test(v.trim()) && v.trim() !== "0" ? `${v.trim()}px` : v.trim());

/** The value a smaller screen inherits: the nearest larger screen that sets it. */
export function inheritedValue(values: Responsive | undefined, device: Device, prop: StyleProp): { value: unknown; from: Device } | null {
  const order = DEVICES.slice(0, DEVICES.indexOf(device));
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const v = values?.[order[i]!]?.[prop];
    if (v !== undefined) return { value: v, from: order[i]! };
  }
  return null;
}

function LengthInput({ id, value, placeholder, onChange, invalidLabel }: { id?: string; value: string | undefined; placeholder?: string; onChange: (v: string | undefined) => void; invalidLabel: string }) {
  const [text, setText] = useState(value ?? "");
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value ?? "");
  }
  const bad = text.trim() !== "" && !LENGTH.test(asLength(text));
  return (
    <input
      id={id}
      dir="ltr"
      value={text}
      placeholder={placeholder}
      aria-invalid={bad || undefined}
      title={bad ? invalidLabel : undefined}
      onChange={(e) => {
        setText(e.target.value);
        const v = asLength(e.target.value);
        if (!v) onChange(undefined);
        else if (LENGTH.test(v)) onChange(v);
      }}
      className={cn(control, "px-2 font-mono text-xs", bad && "border-destructive")}
    />
  );
}

function BoxInput({ value, placeholder, onChange, labels, invalidLabel }: { value: [string, string, string, string] | undefined; placeholder?: [string, string, string, string]; onChange: (v: [string, string, string, string] | undefined) => void; labels: [string, string, string, string]; invalidLabel: string }) {
  const [linked, setLinked] = useState(false);
  const set = (i: number, v: string | undefined) => {
    const base = value ?? (["0", "0", "0", "0"] as [string, string, string, string]);
    const next = (linked ? [0, 1, 2, 3].map(() => v ?? "0") : base.map((x, k) => (k === i ? (v ?? "0") : x))) as [string, string, string, string];
    onChange(next.every((x) => x === "0") && v === undefined ? undefined : next);
  };
  return (
    <div className="flex items-center gap-1">
      <div className="grid flex-1 grid-cols-4 gap-1">
        {labels.map((l, i) => (
          <div key={i} className="min-w-0">
            <LengthInput value={value?.[i]} placeholder={placeholder?.[i] ?? "0"} onChange={(v) => set(i, v)} invalidLabel={invalidLabel} />
            <span className="block truncate text-center text-[10px] text-muted-foreground">{l}</span>
          </div>
        ))}
      </div>
      <button type="button" aria-pressed={linked} onClick={() => setLinked((x) => !x)} title={labels.join(" = ")} className={cn("mb-3 inline-flex size-7 shrink-0 items-center justify-center rounded-md border text-xs", linked ? "border-brand-orange-strong bg-brand-orange/10" : "text-muted-foreground")}>
        ⛓
      </button>
    </div>
  );
}

export function StylePanel({ style, device, onChange, inner, onUpload }: { style: Responsive | undefined; device: Device; onChange: (next: Responsive | undefined) => void; inner?: readonly StyleProp[]; onUpload: (file: File) => Promise<string | null> }) {
  const t = useTranslations("BuilderEditor.style");
  const own = style?.[device] ?? {};
  const setProp = (prop: StyleProp, value: unknown) => {
    const next: Record<string, unknown> = { ...own };
    if (value === undefined || value === "") delete next[prop];
    else next[prop] = value;
    const all: Responsive = { ...(style ?? {}) };
    if (Object.keys(next).length) all[device] = next as Style;
    else delete all[device];
    onChange(Object.keys(all).length ? all : undefined);
  };
  const sides: [string, string, string, string] = [t("sides.top"), t("sides.end"), t("sides.bottom"), t("sides.start")];
  const value = (o: string, key: string) => (t.has(`values.${key}.${o}`) ? t(`values.${key}.${o}`) : t.has(`values.${o}`) ? t(`values.${o}`) : o);

  return (
    <div>
      <p className="border-b bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">{t(`deviceHelp.${device}`)}</p>
      {STYLE_GROUPS.map((g, gi) => (
        <Section key={g.key} title={t(`groups.${g.key}`)} defaultOpen={gi === 0}>
          {g.props.map((spec) => (
            <StyleRow key={spec.prop} spec={spec} own={own} style={style} device={device} setProp={setProp} sides={sides} value={value} inner={inner} onUpload={onUpload} />
          ))}
        </Section>
      ))}
    </div>
  );
}

function StyleRow({
  spec,
  own,
  style,
  device,
  setProp,
  sides,
  value: optionLabel,
  inner,
  onUpload,
}: {
  spec: Spec;
  own: Style;
  style: Responsive | undefined;
  device: Device;
  setProp: (p: StyleProp, v: unknown) => void;
  sides: [string, string, string, string];
  value: (o: string, key: string) => string;
  inner?: readonly StyleProp[];
  onUpload: (file: File) => Promise<string | null>;
}) {
  const t = useTranslations("BuilderEditor.style");
  const id = useId();
  const p = spec.prop;
  const v = own[p] as unknown;
  const from = inheritedValue(style, device, p);
  const hint = v === undefined && from ? t("inherited", { device: t(`devices.${from.from}`) }) : null;
  const ph = from && typeof from.value !== "object" ? String(from.value) : undefined;
  const label = t(`props.${p}`) + (inner?.includes(p) ? " *" : "");
  const common = { label, htmlFor: id, set: v !== undefined, onReset: () => setProp(p, undefined), resetLabel: t("reset"), hint };
  const invalid = t("invalidLength");

  switch (spec.kind) {
    case "length":
      return (
        <Row {...common}>
          <LengthInput id={id} value={v as string | undefined} placeholder={ph ?? "auto"} onChange={(x) => setProp(p, x)} invalidLabel={invalid} />
        </Row>
      );
    case "box":
      return (
        <div className="space-y-1">
          <Row {...common}>
            <span />
          </Row>
          <BoxInput value={v as [string, string, string, string] | undefined} placeholder={from?.value as [string, string, string, string] | undefined} onChange={(x) => setProp(p, x)} labels={sides} invalidLabel={invalid} />
        </div>
      );
    case "enum":
      return (
        <Row {...common}>
          <select id={id} value={(v as string | undefined) ?? ""} onChange={(e) => setProp(p, e.target.value || undefined)} className={cn(control, "px-1.5 text-xs")}>
            <option value="">{ph ? optionLabel(ph, p) : t("default")}</option>
            {spec.options!.map((o) => (
              <option key={o} value={o}>
                {optionLabel(o, p)}
              </option>
            ))}
          </select>
        </Row>
      );
    case "number":
      return (
        <Row {...common}>
          <input
            id={id}
            type="number"
            dir="ltr"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={v === undefined ? "" : String(v)}
            placeholder={ph}
            onChange={(e) => {
              if (e.target.value === "") return setProp(p, undefined);
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              const clamped = Math.min(spec.max!, Math.max(spec.min!, n));
              setProp(p, spec.step && spec.step < 1 ? Math.round(clamped * 100) / 100 : Math.round(clamped));
            }}
            className={cn(control, "px-2 tabular-nums")}
          />
        </Row>
      );
    case "color":
      return (
        <Row {...common}>
          <ColorWithTokens value={v as string | undefined} placeholder={ph} onChange={(x) => setProp(p, x)} />
        </Row>
      );
    case "font":
      return (
        <Row {...common}>
          <select id={id} value={(v as string | undefined) ?? ""} onChange={(e) => setProp(p, e.target.value || undefined)} className={cn(control, "px-1.5 text-xs")}>
            <option value="">{t("default")}</option>
            {Object.keys(FONTS).map((f) => (
              <option key={f} value={f}>
                {t(`fonts.${f}`)}
              </option>
            ))}
          </select>
        </Row>
      );
    case "weight":
      return (
        <Row {...common}>
          <select id={id} value={v === undefined ? "" : String(v)} onChange={(e) => setProp(p, e.target.value ? Number(e.target.value) : undefined)} className={cn(control, "px-1.5 text-xs")}>
            <option value="">{ph ?? t("default")}</option>
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </Row>
      );
    case "shadow":
      return (
        <Row {...common}>
          <select id={id} value={typeof v === "string" ? v : ""} onChange={(e) => setProp(p, e.target.value || undefined)} className={cn(control, "px-1.5 text-xs")}>
            <option value="">{t("default")}</option>
            {Object.keys(SHADOW_PRESETS).map((s) => (
              <option key={s} value={s}>
                {t(`shadows.${s}`)}
              </option>
            ))}
          </select>
        </Row>
      );
    case "image":
      return <BackgroundImage common={common} value={v as string | undefined} onChange={(x) => setProp(p, x)} onUpload={onUpload} />;
    case "gradient": {
      const g = v as Style["gradient"];
      return (
        <div className="space-y-2">
          <Row {...common}>
            <select
              id={id}
              value={g?.type ?? ""}
              onChange={(e) => setProp(p, e.target.value ? { type: e.target.value, angle: g?.angle ?? 180, from: g?.from ?? "#ffffff", to: g?.to ?? "#000000" } : undefined)}
              className={cn(control, "px-1.5 text-xs")}
            >
              <option value="">{t("none")}</option>
              <option value="linear">{t("values.linear")}</option>
              <option value="radial">{t("values.radial")}</option>
            </select>
          </Row>
          {g ? (
            <div className="grid grid-cols-2 gap-2 ps-2">
              <ColorInput value={g.from} onChange={(x) => setProp(p, { ...g, from: x ?? "#ffffff" })} clearLabel={t("reset")} />
              <ColorInput value={g.to} onChange={(x) => setProp(p, { ...g, to: x ?? "#000000" })} clearLabel={t("reset")} />
              {g.type === "linear" ? (
                <label className="col-span-2 flex items-center gap-2 text-xs">
                  {t("angle")}
                  <input type="range" min={0} max={360} value={g.angle} onChange={(e) => setProp(p, { ...g, angle: Number(e.target.value) })} className="flex-1 accent-brand-orange-strong" />
                  <span className="w-10 tabular-nums">{g.angle}°</span>
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    }
    case "filter": {
      const f = (v as Style["filter"]) ?? {};
      const keys: [keyof NonNullable<Style["filter"]>, number, number][] = [
        ["blur", 0, 50],
        ["brightness", 0, 300],
        ["contrast", 0, 300],
        ["grayscale", 0, 100],
        ["saturate", 0, 300],
        ["hue", 0, 360],
      ];
      return (
        <div className="space-y-1.5">
          <Row {...common}>
            <span />
          </Row>
          {keys.map(([k, min, max]) => (
            <label key={k} className="flex items-center gap-2 ps-2 text-xs">
              <span className="w-20 shrink-0 text-muted-foreground">{t(`filters.${k}`)}</span>
              <input
                type="range"
                min={min}
                max={max}
                value={f[k] ?? (k === "brightness" || k === "contrast" || k === "saturate" ? 100 : 0)}
                onChange={(e) => {
                  const next = { ...f, [k]: Number(e.target.value) };
                  setProp(p, next);
                }}
                className="flex-1 accent-brand-orange-strong"
              />
              <span className="w-9 text-end tabular-nums">{f[k] ?? "–"}</span>
            </label>
          ))}
        </div>
      );
    }
  }
}

function ColorWithTokens({ value, placeholder, onChange }: { value: string | undefined; placeholder?: string; onChange: (v: string | undefined) => void }) {
  const t = useTranslations("BuilderEditor.style");
  return (
    <div className="space-y-1">
      <ColorInput value={value} onChange={onChange} clearLabel={t("reset")} placeholder={placeholder} />
      <div className="flex flex-wrap gap-1">
        {TOKENS.slice(0, 8).map((k) => (
          <button key={k} type="button" title={k} aria-label={k} onClick={() => onChange(`var(--${k})`)} className={cn("size-5 rounded-full border", value === `var(--${k})` && "ring-2 ring-brand-orange-strong ring-offset-1")} style={{ background: `var(--${k})` }} />
        ))}
      </div>
    </div>
  );
}

type RowProps = Omit<React.ComponentProps<typeof Row>, "children">;

function BackgroundImage({ common, value, onChange, onUpload }: { common: RowProps; value: string | undefined; onChange: (v: string | undefined) => void; onUpload: (file: File) => Promise<string | null> }) {
  const t = useTranslations("BuilderEditor");
  const [busy, setBusy] = useState(false);
  return (
    <Row {...common}>
      <div className="flex items-center gap-1">
        <label className="inline-flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center truncate rounded-lg border px-2 text-xs hover:bg-accent">
          {busy ? t("uploading") : value ? value.split("/").pop() : t("upload")}
          <input
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setBusy(true);
              const src = await onUpload(file);
              setBusy(false);
              if (src) onChange(src);
            }}
          />
        </label>
      </div>
    </Row>
  );
}

/** What changes when the pointer is over the element (all screen sizes). */
export function HoverPanel({ hover, onChange }: { hover: HoverStyle | undefined; onChange: (next: HoverStyle | undefined) => void }) {
  const t = useTranslations("BuilderEditor.style");
  const h = hover ?? {};
  const set = (k: keyof HoverStyle, v: unknown) => {
    const next: Record<string, unknown> = { ...h };
    if (v === undefined || v === "") delete next[k];
    else next[k] = v;
    onChange(Object.keys(next).length ? (next as HoverStyle) : undefined);
  };
  const num = (k: "opacity" | "scale" | "translateY" | "rotate", min: number, max: number, step: number) => (
    <Row label={t(`hover.${k}`)} set={h[k] !== undefined} onReset={() => set(k, undefined)} resetLabel={t("reset")}>
      <input
        type="number"
        dir="ltr"
        min={min}
        max={max}
        step={step}
        value={h[k] ?? ""}
        onChange={(e) => {
          if (e.target.value === "") return set(k, undefined);
          const n = Math.min(max, Math.max(min, Number(e.target.value)));
          if (Number.isFinite(n)) set(k, step < 1 ? Math.round(n * 100) / 100 : Math.round(n));
        }}
        className={cn(control, "px-2 tabular-nums")}
      />
    </Row>
  );
  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-muted-foreground">{t("hover.help")}</p>
      {(["color", "background", "borderColor"] as const).map((k) => (
        <Row key={k} label={t(`hover.${k}`)} set={h[k] !== undefined} onReset={() => set(k, undefined)} resetLabel={t("reset")}>
          <ColorWithTokens value={h[k]} onChange={(v) => set(k, v)} />
        </Row>
      ))}
      <Row label={t("hover.shadow")} set={h.shadow !== undefined} onReset={() => set("shadow", undefined)} resetLabel={t("reset")}>
        <select value={typeof h.shadow === "string" ? h.shadow : ""} onChange={(e) => set("shadow", e.target.value || undefined)} className={cn(control, "px-1.5 text-xs")}>
          <option value="">{t("default")}</option>
          {Object.keys(SHADOW_PRESETS).map((s) => (
            <option key={s} value={s}>
              {t(`shadows.${s}`)}
            </option>
          ))}
        </select>
      </Row>
      {num("opacity", 0, 1, 0.05)}
      {num("scale", 0.5, 2, 0.01)}
      {num("translateY", -50, 50, 1)}
      {num("rotate", -180, 180, 1)}
    </div>
  );
}
