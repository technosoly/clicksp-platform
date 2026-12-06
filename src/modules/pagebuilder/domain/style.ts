import { z } from "zod";
import { checkCss } from "@/modules/appearance/domain/document";
import { FONTS, TOKENS, type FontKey } from "@/modules/appearance/domain/registry";

/**
 * Element styles of the page builder: typed values only. Every value is
 * checked against a pattern or a short list before it is written into CSS,
 * so nothing in a style can close the <style> element, load a file from
 * elsewhere or run script. Free CSS goes through checkCss (ADR 0004).
 *
 * Pure: shared by the server (validation, rendering) and the editor.
 */

export const DEVICES = ["desktop", "tablet", "mobile"] as const;
export type Device = (typeof DEVICES)[number];
/** Tailwind's breakpoints: tablet below lg (1024px), phone below sm (640px). */
export const MEDIA: Record<Device, string | null> = { desktop: null, tablet: "(max-width: 1023.98px)", mobile: "(max-width: 639.98px)" };
/** Where a device's own range starts and ends (visibility per device). */
export const ONLY: Record<Device, string> = { desktop: "(min-width: 1024px)", tablet: "(min-width: 640px) and (max-width: 1023.98px)", mobile: "(max-width: 639.98px)" };
export const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, tablet: 820, mobile: 390 };

// Values -----------------------------------------------------------------------------------------

/** A colour: hex, transparent, currentColor or one of the site's theme colours. */
const COLOR = new RegExp(`^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent|currentColor|var\\(--(?:${TOKENS.join("|")})\\))$`, "i");
export const Color = z.string().max(40).regex(COLOR);
/** A length: a number with a unit, or auto. */
const LENGTH = /^(?:auto|0|-?\d{1,4}(?:\.\d{1,2})?(?:px|%|em|rem|vw|vh))$/;
export const Length = z.string().max(12).regex(LENGTH);
const num = (min: number, max: number) => z.number().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
/** Four sides, in logical order (block start, inline end, block end, inline start). */
export const Box = z.tuple([Length, Length, Length, Length]);
/** A site path for a picture: an uploaded file (/media/...) or a file of the site (/brand/...). */
export const SitePath = z
  .string()
  .max(300)
  .regex(/^\/(?!\/)[A-Za-z0-9._~\-/%]*$/)
  .refine((p) => !p.includes(".."), "path");

export { FONTS, type FontKey };
const fontKeys = Object.keys(FONTS) as [FontKey, ...FontKey[]];

export const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
export const SHADOW_PRESETS = {
  none: "none",
  sm: "0 1px 3px rgb(0 0 0 / 0.12)",
  md: "0 4px 12px rgb(0 0 0 / 0.14)",
  lg: "0 12px 32px rgb(0 0 0 / 0.18)",
  xl: "0 24px 48px rgb(0 0 0 / 0.22)",
} as const;

const Shadow = z.object({ x: int(-100, 100), y: int(-100, 100), blur: int(0, 200), spread: int(-100, 100), color: Color, inset: z.boolean().optional() }).strict();
const Gradient = z.object({ type: z.enum(["linear", "radial"]), angle: int(0, 360), from: Color, to: Color, fromStop: int(0, 100).optional(), toStop: int(0, 100).optional() }).strict();
const Filters = z.object({ blur: num(0, 50), brightness: int(0, 300), contrast: int(0, 300), grayscale: int(0, 100), saturate: int(0, 300), hue: int(0, 360) }).partial().strict();

export const Style = z
  .object({
    // Typography
    fontFamily: z.enum(fontKeys),
    fontSize: Length,
    fontWeight: z.number().int().refine((w) => (WEIGHTS as readonly number[]).includes(w)),
    color: Color,
    lineHeight: num(0.5, 4),
    letterSpacing: num(-10, 40),
    textAlign: z.enum(["start", "center", "end", "justify"]),
    textTransform: z.enum(["none", "uppercase", "lowercase", "capitalize"]),
    fontStyle: z.enum(["normal", "italic"]),
    textDecoration: z.enum(["none", "underline", "line-through"]),
    // Layout
    width: Length,
    height: Length,
    minWidth: Length,
    maxWidth: Length,
    minHeight: Length,
    maxHeight: Length,
    padding: Box,
    margin: Box,
    display: z.enum(["block", "flex", "grid", "inline-block", "inline-flex"]),
    flexDirection: z.enum(["row", "row-reverse", "column", "column-reverse"]),
    flexWrap: z.enum(["nowrap", "wrap"]),
    justifyContent: z.enum(["start", "center", "end", "space-between", "space-around", "space-evenly", "stretch"]),
    alignItems: z.enum(["start", "center", "end", "stretch", "baseline"]),
    alignSelf: z.enum(["auto", "start", "center", "end", "stretch"]),
    gap: Length,
    gridColumns: int(1, 12),
    gridRows: int(1, 12),
    gridSpan: int(1, 12),
    flexGrow: int(0, 10),
    order: int(-20, 20),
    position: z.enum(["static", "relative", "absolute", "sticky", "fixed"]),
    inset: Box,
    overflow: z.enum(["visible", "hidden", "auto", "clip"]),
    zIndex: int(-10, 9999),
    objectFit: z.enum(["fill", "contain", "cover", "none"]),
    aspectRatio: z.enum(["auto", "1/1", "4/3", "3/2", "16/9", "21/9", "3/4", "9/16"]),
    // Appearance
    background: Color,
    backgroundImage: SitePath,
    backgroundSize: z.enum(["auto", "cover", "contain"]),
    backgroundPosition: z.enum(["center", "top", "bottom", "left", "right"]),
    backgroundRepeat: z.enum(["no-repeat", "repeat", "repeat-x", "repeat-y"]),
    backgroundAttachment: z.enum(["scroll", "fixed"]),
    gradient: Gradient,
    borderWidth: Box,
    borderStyle: z.enum(["none", "solid", "dashed", "dotted", "double"]),
    borderColor: Color,
    radius: Box,
    shadow: z.union([z.enum(Object.keys(SHADOW_PRESETS) as [keyof typeof SHADOW_PRESETS]), Shadow]),
    opacity: num(0, 1),
    filter: Filters,
    transition: int(0, 3000),
    cursor: z.enum(["auto", "pointer", "default"]),
  })
  .partial()
  .strict();
export type Style = z.infer<typeof Style>;
export type StyleProp = keyof Style;

/** What may change on hover. */
export const HoverStyle = z
  .object({
    color: Color,
    background: Color,
    borderColor: Color,
    opacity: num(0, 1),
    shadow: Style.shape.shadow,
    scale: num(0.5, 2),
    translateY: int(-50, 50),
    rotate: int(-180, 180),
  })
  .partial()
  .strict();
export type HoverStyle = z.infer<typeof HoverStyle>;

export const Responsive = z.object({ desktop: Style, tablet: Style, mobile: Style }).partial().strict();
export type Responsive = z.infer<typeof Responsive>;

// CSS output ------------------------------------------------------------------------------------

const shadowCss = (s: NonNullable<Style["shadow"]>) => (typeof s === "string" ? SHADOW_PRESETS[s] : `${s.inset ? "inset " : ""}${s.x}px ${s.y}px ${s.blur}px ${s.spread}px ${s.color}`);
const ALIGN: Record<string, string> = { start: "flex-start", end: "flex-end" };
const flexValue = (v: string) => ALIGN[v] ?? v;

function filterCss(f: NonNullable<Style["filter"]>): string {
  const parts: string[] = [];
  if (f.blur !== undefined) parts.push(`blur(${f.blur}px)`);
  if (f.brightness !== undefined) parts.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== undefined) parts.push(`contrast(${f.contrast}%)`);
  if (f.grayscale !== undefined) parts.push(`grayscale(${f.grayscale}%)`);
  if (f.saturate !== undefined) parts.push(`saturate(${f.saturate}%)`);
  if (f.hue !== undefined) parts.push(`hue-rotate(${f.hue}deg)`);
  return parts.join(" ") || "none";
}

/** A background picture: a site path only (checked by SitePath), quoted and with no character that could end the string. */
export const cssUrl = (path: string) => `url("${path.replace(/["\\\n\r]/g, "")}")`;

/** CSS declarations for a style. Props listed in `only` (when given) are kept, the rest dropped. */
export function declarations(s: Style, only?: ReadonlySet<StyleProp>): string[] {
  const out: string[] = [];
  const has = (p: StyleProp) => s[p] !== undefined && (!only || only.has(p));
  const add = (prop: string, value: string | number) => out.push(`${prop}:${value}`);
  if (has("fontFamily")) add("font-family", FONTS[s.fontFamily!]);
  if (has("fontSize")) add("font-size", s.fontSize!);
  if (has("fontWeight")) add("font-weight", s.fontWeight!);
  if (has("color")) add("color", s.color!);
  if (has("lineHeight")) add("line-height", s.lineHeight!);
  if (has("letterSpacing")) add("letter-spacing", `${s.letterSpacing}px`);
  if (has("textAlign")) add("text-align", s.textAlign!);
  if (has("textTransform")) add("text-transform", s.textTransform!);
  if (has("fontStyle")) add("font-style", s.fontStyle!);
  if (has("textDecoration")) add("text-decoration", s.textDecoration!);
  if (has("width")) add("width", s.width!);
  if (has("height")) add("height", s.height!);
  if (has("minWidth")) add("min-width", s.minWidth!);
  if (has("maxWidth")) add("max-width", s.maxWidth!);
  if (has("minHeight")) add("min-height", s.minHeight!);
  if (has("maxHeight")) add("max-height", s.maxHeight!);
  if (has("padding")) {
    const [bs, ie, be, is] = s.padding!;
    out.push(`padding-block:${bs} ${be}`, `padding-inline:${is} ${ie}`);
  }
  if (has("margin")) {
    const [bs, ie, be, is] = s.margin!;
    out.push(`margin-block:${bs} ${be}`, `margin-inline:${is} ${ie}`);
  }
  if (has("display")) add("display", s.display!);
  if (has("flexDirection")) add("flex-direction", s.flexDirection!);
  if (has("flexWrap")) add("flex-wrap", s.flexWrap!);
  if (has("justifyContent")) add("justify-content", flexValue(s.justifyContent!));
  if (has("alignItems")) add("align-items", flexValue(s.alignItems!));
  if (has("alignSelf")) add("align-self", flexValue(s.alignSelf!));
  if (has("gap")) add("gap", s.gap!);
  if (has("gridColumns")) add("grid-template-columns", `repeat(${s.gridColumns},minmax(0,1fr))`);
  if (has("gridRows")) add("grid-template-rows", `repeat(${s.gridRows},auto)`);
  if (has("gridSpan")) add("grid-column", `span ${s.gridSpan}/span ${s.gridSpan}`);
  if (has("flexGrow")) add("flex-grow", s.flexGrow!);
  if (has("order")) add("order", s.order!);
  if (has("position")) add("position", s.position!);
  if (has("inset")) {
    const [top, end, bottom, start] = s.inset!;
    out.push(`inset-block:${top} ${bottom}`, `inset-inline:${start} ${end}`);
  }
  if (has("overflow")) add("overflow", s.overflow!);
  if (has("zIndex")) add("z-index", s.zIndex!);
  if (has("objectFit")) add("object-fit", s.objectFit!);
  if (has("aspectRatio")) add("aspect-ratio", s.aspectRatio!);
  if (has("background")) add("background-color", s.background!);
  const images: string[] = [];
  if (has("gradient")) {
    const g = s.gradient!;
    const stops = `${g.from}${g.fromStop !== undefined ? ` ${g.fromStop}%` : ""},${g.to}${g.toStop !== undefined ? ` ${g.toStop}%` : ""}`;
    images.push(g.type === "linear" ? `linear-gradient(${g.angle}deg,${stops})` : `radial-gradient(circle,${stops})`);
  }
  if (has("backgroundImage")) images.push(cssUrl(s.backgroundImage!));
  if (images.length) add("background-image", images.join(","));
  if (has("backgroundSize")) add("background-size", s.backgroundSize!);
  if (has("backgroundPosition")) add("background-position", s.backgroundPosition!);
  if (has("backgroundRepeat")) add("background-repeat", s.backgroundRepeat!);
  if (has("backgroundAttachment")) add("background-attachment", s.backgroundAttachment!);
  if (has("borderWidth")) {
    const [bs, ie, be, is] = s.borderWidth!;
    out.push(`border-block-width:${bs} ${be}`, `border-inline-width:${is} ${ie}`);
    if (!s.borderStyle) add("border-style", "solid");
  }
  if (has("borderStyle")) add("border-style", s.borderStyle!);
  if (has("borderColor")) add("border-color", s.borderColor!);
  if (has("radius")) {
    // Logical corners: start-start, start-end, end-end, end-start.
    const [ss, se, ee, es] = s.radius!;
    out.push(`border-start-start-radius:${ss}`, `border-start-end-radius:${se}`, `border-end-end-radius:${ee}`, `border-end-start-radius:${es}`);
  }
  if (has("shadow")) add("box-shadow", shadowCss(s.shadow!));
  if (has("opacity")) add("opacity", s.opacity!);
  if (has("filter")) add("filter", filterCss(s.filter!));
  if (has("transition")) add("transition", `all ${s.transition}ms ease`);
  if (has("cursor")) add("cursor", s.cursor!);
  return out;
}

export function hoverDeclarations(h: HoverStyle): string[] {
  const out: string[] = [];
  if (h.color) out.push(`color:${h.color}`);
  if (h.background) out.push(`background-color:${h.background}`);
  if (h.borderColor) out.push(`border-color:${h.borderColor}`);
  if (h.opacity !== undefined) out.push(`opacity:${h.opacity}`);
  if (h.shadow) out.push(`box-shadow:${shadowCss(h.shadow)}`);
  const transform: string[] = [];
  if (h.translateY !== undefined) transform.push(`translateY(${h.translateY}px)`);
  if (h.scale !== undefined) transform.push(`scale(${h.scale})`);
  if (h.rotate !== undefined) transform.push(`rotate(${h.rotate}deg)`);
  if (transform.length) out.push(`transform:${transform.join(" ")}`);
  return out;
}

/**
 * Custom CSS of one element: `selector` stands for the element (as in
 * "selector:hover { ... }"); text without braces is a list of declarations
 * for the element itself. Returns null when checkCss refuses it.
 */
export function scopedCss(css: string, selector: string): string | null {
  const text = css.trim();
  if (!text) return "";
  if (checkCss(text) !== null) return null;
  if (!text.includes("{")) return `${selector}{${text}}`;
  return text.replace(/\bselector\b/g, selector);
}

/** The effective style of a device: desktop values, then tablet, then phone (each smaller size inherits the larger ones). */
export function effectiveStyle(r: Responsive | undefined, device: Device): Style {
  if (!r) return {};
  if (device === "desktop") return { ...r.desktop };
  if (device === "tablet") return { ...r.desktop, ...r.tablet };
  return { ...r.desktop, ...r.tablet, ...r.mobile };
}
