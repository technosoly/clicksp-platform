import { z } from "zod";
import { Href } from "@/modules/pagebuilder/domain/rich-text";
import { DEVICES, FONT_KEYS, FONTS, LOOK_PAGES, PAGE_KEYS, TOKENS, elementOf, isEditableTextKey, type Device, type PageKey, type Token } from "./registry";

/**
 * The page appearance document: the whole site's look in one JSON value.
 *
 *   tokens  theme colours and the base text size (every storefront page)
 *   pages   per page: style values for its registered elements, per screen
 *           size, and optional custom CSS ("code" mode)
 *   text    wording that replaces a translation message, per language
 *
 * Safety: element selectors come from the code registry, never from the
 * document. Style values are numbers in fixed ranges, hex colours or words
 * from fixed lists, so they are written into CSS as they are. Custom CSS is
 * checked by checkCss (no markup, no escapes, no url(), @import or other way
 * to load anything). Wording is plain text checked by checkText. Nothing in
 * a document is ever run as HTML or JavaScript.
 *
 * Pure: shared by the server (rendering, validation) and the editor
 * (instant preview).
 */

export const LIMITS = { css: 20_000, text: 600, bytes: 512 * 1024 } as const;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export const Color = z.string().regex(HEX);
const px = (min: number, max: number) => z.number().int().min(min).max(max);

export const SHADOWS = { none: "none", sm: "0 1px 3px rgb(0 0 0 / 0.12)", md: "0 4px 12px rgb(0 0 0 / 0.14)", lg: "0 12px 32px rgb(0 0 0 / 0.18)" } as const;
export const ALIGNS = ["start", "center", "end"] as const;
export const WEIGHTS = [300, 400, 500, 600, 700, 800, 900] as const;

export const Style = z
  .object({
    hidden: z.boolean(),
    color: Color,
    background: Color,
    fontSize: px(8, 96),
    fontWeight: z.number().int().refine((w) => (WEIGHTS as readonly number[]).includes(w)),
    lineHeight: z.number().min(1).max(3),
    textAlign: z.enum(ALIGNS),
    paddingBlock: px(0, 200),
    paddingInline: px(0, 200),
    marginBlock: px(-100, 200),
    gap: px(0, 120),
    radius: px(0, 100),
    borderWidth: px(0, 12),
    borderColor: Color,
    shadow: z.enum(Object.keys(SHADOWS) as [keyof typeof SHADOWS]),
    width: px(0, 2000),
    maxWidth: px(0, 2000),
    height: px(0, 1000),
    opacity: z.number().min(0).max(1),
    order: z.number().int().min(-20).max(20),
  })
  .partial()
  .strict();
export type Style = z.infer<typeof Style>;
export type StyleProp = keyof Style;

const ElementLook = z.object({ desktop: Style, tablet: Style, mobile: Style }).partial().strict();
export type ElementLook = z.infer<typeof ElementLook>;

const PageLook = z
  .object({
    elements: z.record(z.string().regex(/^[a-zA-Z]{1,40}$/), ElementLook),
    css: z.string().max(LIMITS.css),
  })
  .partial()
  .strict();
export type PageLook = z.infer<typeof PageLook>;

const Tokens = z
  .object({ ...Object.fromEntries(TOKENS.map((t) => [t, Color])), baseSize: px(12, 22), radius: px(0, 32) })
  .partial()
  .strict() as z.ZodType<Partial<Record<Token, string>> & { baseSize?: number; radius?: number }>;

const TextValue = z.object({ fa: z.string().max(LIMITS.text), en: z.string().max(LIMITS.text) }).partial().strict();

// Global settings of the page builder (fonts, layout, buttons, menus, site-wide custom code).

const MenuLink = z.object({ label: z.object({ fa: z.string().max(120), en: z.string().max(120) }).partial().strict(), href: Href, newTab: z.boolean().optional() }).strict();
const MenuItem = MenuLink.extend({ children: z.array(MenuLink).max(30).optional() }).strict();
export const Menu = z.object({ id: z.string().regex(/^[a-z0-9]{4,16}$/), name: z.string().min(1).max(80), items: z.array(MenuItem).max(40) }).strict();
export type Menu = z.infer<typeof Menu>;
export const GLOBAL_CODE_LIMIT = 50_000;

export const GlobalSettings = z
  .object({
    fonts: z.object({ body: z.enum(FONT_KEYS), heading: z.enum(FONT_KEYS) }).partial().strict(),
    container: px(640, 1920),
    sectionGap: px(0, 200),
    elementGap: px(0, 120),
    buttons: z
      .object({ background: Color, color: Color, hoverBackground: Color, hoverColor: Color, radius: px(0, 60), paddingBlock: px(0, 60), paddingInline: px(0, 120), fontSize: px(10, 40), fontWeight: z.number().int().refine((w) => (WEIGHTS as readonly number[]).includes(w)) })
      .partial()
      .strict(),
    menus: z.array(Menu).max(20),
    /** Site-wide HTML and JavaScript, run only inside an isolated frame (ADR 0005). */
    code: z.string().max(GLOBAL_CODE_LIMIT),
  })
  .partial()
  .strict();
export type GlobalSettings = z.infer<typeof GlobalSettings>;

export const LookDocument = z
  .object({
    v: z.literal(1),
    tokens: Tokens,
    pages: z.record(z.string(), PageLook),
    text: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_.]{0,150}$/), TextValue),
    global: GlobalSettings.optional(),
  })
  .strict();
export type LookDocument = { v: 1; tokens: Partial<Record<Token, string>> & { baseSize?: number; radius?: number }; pages: Partial<Record<PageKey, PageLook>>; text: Record<string, { fa?: string; en?: string }>; global?: GlobalSettings };

export const EMPTY_DOCUMENT: LookDocument = { v: 1, tokens: {}, pages: {}, text: {} };

// Custom CSS ------------------------------------------------------------------------------------

/**
 * Words that could load something from elsewhere, run script in old
 * browsers, or break out of the <style> element. Checked on the CSS with and
 * without comments, case-insensitively.
 */
const CSS_FORBIDDEN = [/</, /\\/, /@import/i, /@charset/i, /@namespace/i, /@font-face/i, /url\s*\(/i, /image-set\s*\(/i, /image\s*\(/i, /element\s*\(/i, /src\s*\(/i, /expression\s*\(/i, /javascript\s*:/i, /behavior\s*:/i, /-moz-binding/i, /&#/];
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;

export type CssProblem = "too_long" | "forbidden" | "unbalanced" | "control";

/** Checks custom CSS; returns the problem, or null when it is safe to put in a <style> element. */
export function checkCss(css: string): CssProblem | null {
  if (css.length > LIMITS.css) return "too_long";
  if (CONTROL.test(css)) return "control";
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (bare.includes("/*")) return "unbalanced"; // an unclosed comment would swallow what follows
  for (const re of CSS_FORBIDDEN) if (re.test(css) || re.test(bare)) return "forbidden";
  let depth = 0;
  let quote: string | null = null;
  for (const ch of bare) {
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\n") return "unbalanced";
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth < 0) return "unbalanced";
    }
  }
  return depth === 0 && quote === null ? null : "unbalanced";
}

// Wording ---------------------------------------------------------------------------------------

/** The {placeholders} of a message, sorted; null when the message can't be edited as plain text (plural, select, rich tags). */
export function messageArgs(message: string): string[] | null {
  if (/[<>]/.test(message) || /\{[^{}]*,/.test(message) || /\{[^{}]*\{/.test(message)) return null;
  const args = [...message.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]!);
  const stripped = message.replace(/\{[A-Za-z0-9_]+\}/g, "");
  if (/[{}]/.test(stripped)) return null;
  return [...new Set(args)].sort();
}

export type TextProblem = "too_long" | "control" | "markup" | "placeholders";

/** Checks replacement wording against the built-in message: same {placeholders}, plain text only. "" means "use the built-in wording". */
export function checkText(value: string, original: string): TextProblem | null {
  if (value.length > LIMITS.text) return "too_long";
  if (CONTROL.test(value) || /[\r\n\t]/.test(value)) return "control";
  if (/[<>]/.test(value)) return "markup";
  if (value === "") return null;
  const want = messageArgs(original);
  const got = messageArgs(value);
  if (!want || !got || want.join() !== got.join()) return "placeholders";
  return null;
}

/** A plain-text replacement as an ICU message: apostrophes doubled so they show as typed. */
export const toIcu = (value: string) => value.replace(/'/g, "''");

/** Fills a message's {placeholders} (for the editor's preview of wording). */
export const fillArgs = (message: string, args: Record<string, string>) => message.replace(/\{([A-Za-z0-9_]+)\}/g, (_, k: string) => args[k] ?? `{${k}}`);

// Validation of a whole document ---------------------------------------------------------------

export type DocumentProblem = { path: string; problem: string };

/**
 * Validates an edited document: schema, known pages and elements, safe CSS,
 * and wording only for editable messages with matching placeholders.
 * `messageAt` gives the built-in message for a key and language (or null).
 */
export function validateDocument(input: unknown, messageAt: (key: string, locale: "fa" | "en") => string | null): { document: LookDocument } | { error: DocumentProblem } {
  if (JSON.stringify(input ?? null).length > LIMITS.bytes) return { error: { path: "", problem: "too_large" } };
  const parsed = LookDocument.safeParse(input);
  if (!parsed.success) return { error: { path: parsed.error.issues[0]?.path.join(".") ?? "", problem: "invalid" } };
  const doc = parsed.data as LookDocument;
  for (const [page, look] of Object.entries(doc.pages)) {
    if (!(PAGE_KEYS as readonly string[]).includes(page)) return { error: { path: `pages.${page}`, problem: "unknown_page" } };
    for (const el of Object.keys(look?.elements ?? {})) {
      if (!elementOf(page as PageKey, el)) return { error: { path: `pages.${page}.elements.${el}`, problem: "unknown_element" } };
    }
    if (look?.css) {
      const problem = checkCss(look.css);
      if (problem) return { error: { path: `pages.${page}.css`, problem: `css_${problem}` } };
    }
  }
  for (const [key, value] of Object.entries(doc.text)) {
    if (!isEditableTextKey(key)) return { error: { path: `text.${key}`, problem: "not_editable" } };
    for (const locale of ["fa", "en"] as const) {
      const v = value[locale];
      if (v === undefined) continue;
      const original = messageAt(key, locale);
      if (original === null || messageArgs(original) === null) return { error: { path: `text.${key}`, problem: "not_editable" } };
      const problem = checkText(v, original);
      if (problem) return { error: { path: `text.${key}.${locale}`, problem: `text_${problem}` } };
    }
  }
  return { document: cleanDocument(doc) };
}

/**
 * Drops styles of pages and parts the site no longer has (for example parts a
 * redesign removed). Stored drafts and revisions can still hold them; left in,
 * validateDocument would refuse every later save of the whole document.
 */
export function dropRetired(doc: LookDocument): LookDocument {
  const pages: LookDocument["pages"] = {};
  for (const [page, look] of Object.entries(doc.pages) as [PageKey, PageLook | undefined][]) {
    if (!look || !(PAGE_KEYS as readonly string[]).includes(page)) continue;
    const elements = look.elements ? Object.fromEntries(Object.entries(look.elements).filter(([el]) => elementOf(page, el))) : undefined;
    pages[page] = { ...look, ...(elements ? { elements } : {}) };
  }
  return { ...doc, pages };
}

/** Drops empty entries so stored documents stay small and comparable. */
export function cleanDocument(doc: LookDocument): LookDocument {
  const pages: LookDocument["pages"] = {};
  for (const [key, look] of Object.entries(doc.pages) as [PageKey, PageLook | undefined][]) {
    if (!look) continue;
    const elements: Record<string, ElementLook> = {};
    for (const [el, byDevice] of Object.entries(look.elements ?? {})) {
      const kept: ElementLook = {};
      for (const d of DEVICES) {
        const s = byDevice[d];
        if (s && Object.keys(s).length > 0) kept[d] = s;
      }
      if (Object.keys(kept).length > 0) elements[el] = kept;
    }
    const css = look.css?.trim() ? look.css : undefined;
    if (Object.keys(elements).length > 0 || css) pages[key] = { ...(Object.keys(elements).length ? { elements } : {}), ...(css ? { css } : {}) };
  }
  const text: LookDocument["text"] = {};
  for (const [key, value] of Object.entries(doc.text)) {
    const kept = { ...(value.fa ? { fa: value.fa } : {}), ...(value.en ? { en: value.en } : {}) };
    if (kept.fa || kept.en) text[key] = kept;
  }
  const global = doc.global && Object.keys(doc.global).length ? doc.global : undefined;
  return { v: 1, tokens: { ...doc.tokens }, pages, text, ...(global ? { global } : {}) };
}

/** A stored document without retired pages and parts, or the empty one when it no longer matches the schema (then nothing custom shows). */
export function readDocument(value: unknown): LookDocument {
  const parsed = LookDocument.safeParse(value);
  return parsed.success ? dropRetired(parsed.data as LookDocument) : EMPTY_DOCUMENT;
}

// CSS output ------------------------------------------------------------------------------------

/** Tailwind's breakpoints: tablet below lg (1024px), phone below sm (640px). Desktop values apply to every size unless a smaller one overrides them. */
export const MEDIA: Record<Device, string | null> = { desktop: null, tablet: "(max-width: 1023.98px)", mobile: "(max-width: 639.98px)" };

function declarations(s: Style): string[] {
  const out: string[] = [];
  const add = (prop: string, value: string | number) => out.push(`${prop}:${value}`);
  if (s.hidden === true) add("display", "none");
  else if (s.hidden === false) add("display", "revert-layer");
  if (s.color) add("color", s.color);
  if (s.background) add("background", s.background);
  if (s.fontSize !== undefined) add("font-size", `${s.fontSize}px`);
  if (s.fontWeight !== undefined) add("font-weight", s.fontWeight);
  if (s.lineHeight !== undefined) add("line-height", s.lineHeight);
  if (s.textAlign) add("text-align", s.textAlign);
  if (s.paddingBlock !== undefined) add("padding-block", `${s.paddingBlock}px`);
  if (s.paddingInline !== undefined) add("padding-inline", `${s.paddingInline}px`);
  if (s.marginBlock !== undefined) add("margin-block", `${s.marginBlock}px`);
  if (s.gap !== undefined) add("gap", `${s.gap}px`);
  if (s.radius !== undefined) add("border-radius", `${s.radius}px`);
  if (s.borderWidth !== undefined) out.push(`border-width:${s.borderWidth}px`, "border-style:solid");
  if (s.borderColor) add("border-color", s.borderColor);
  if (s.shadow) add("box-shadow", SHADOWS[s.shadow]);
  if (s.width !== undefined) add("width", `${s.width}px`);
  if (s.maxWidth !== undefined) add("max-width", `${s.maxWidth}px`);
  if (s.height !== undefined) add("height", `${s.height}px`);
  if (s.opacity !== undefined) add("opacity", s.opacity);
  if (s.order !== undefined) add("order", s.order);
  return out;
}

/** Theme colours and sizes as CSS variables on :root (the same names globals.css defines). */
export function tokensCss(tokens: LookDocument["tokens"]): string {
  const vars: string[] = [];
  for (const t of TOKENS) if (tokens[t]) vars.push(`--${t}:${tokens[t]}`);
  if (tokens.radius !== undefined) vars.push(`--radius:${tokens.radius}px`);
  const out: string[] = [];
  if (vars.length) out.push(`:root{${vars.join(";")}}`);
  if (tokens.baseSize !== undefined) out.push(`html{font-size:${tokens.baseSize}px}`);
  return out.join("\n");
}

/** The builder's global settings as CSS: variables the builder's elements read, and the fonts. */
export function globalCss(g: GlobalSettings | undefined): string {
  if (!g) return "";
  const vars: string[] = [];
  if (g.container !== undefined) vars.push(`--pb-container:${g.container}px`);
  if (g.sectionGap !== undefined) vars.push(`--pb-section-gap:${g.sectionGap}px`);
  if (g.elementGap !== undefined) vars.push(`--pb-gap:${g.elementGap}px`);
  const b = g.buttons ?? {};
  if (b.background) vars.push(`--pb-btn-bg:${b.background}`);
  if (b.color) vars.push(`--pb-btn-fg:${b.color}`);
  if (b.hoverBackground) vars.push(`--pb-btn-hover-bg:${b.hoverBackground}`);
  if (b.hoverColor) vars.push(`--pb-btn-hover-fg:${b.hoverColor}`);
  if (b.radius !== undefined) vars.push(`--pb-btn-radius:${b.radius}px`);
  if (b.paddingBlock !== undefined) vars.push(`--pb-btn-py:${b.paddingBlock}px`);
  if (b.paddingInline !== undefined) vars.push(`--pb-btn-px:${b.paddingInline}px`);
  if (b.fontSize !== undefined) vars.push(`--pb-btn-size:${b.fontSize}px`);
  if (b.fontWeight !== undefined) vars.push(`--pb-btn-weight:${b.fontWeight}`);
  const out: string[] = [];
  if (vars.length) out.push(`:root{${vars.join(";")}}`);
  if (g.fonts?.body) out.push(`body{font-family:${FONTS[g.fonts.body]}}`);
  if (g.fonts?.heading) out.push(`h1,h2,h3,h4,h5,h6{font-family:${FONTS[g.fonts.heading]}}`);
  return out.join("\n");
}

/** The CSS of one page's element styles, then its custom CSS. */
export function pageCss(page: PageKey, look: PageLook | undefined): string {
  if (!look) return "";
  const byMedia: Record<Device, string[]> = { desktop: [], tablet: [], mobile: [] };
  for (const [key, byDevice] of Object.entries(look.elements ?? {})) {
    const el = elementOf(page, key);
    if (!el) continue;
    for (const d of DEVICES) {
      const s = byDevice[d];
      const decls = s ? declarations(s) : [];
      if (decls.length) byMedia[d].push(`${el.selector}{${decls.join(";")}}`);
    }
  }
  const parts: string[] = [];
  for (const d of DEVICES) {
    if (!byMedia[d].length) continue;
    const rules = byMedia[d].join("\n");
    parts.push(MEDIA[d] ? `@media ${MEDIA[d]}{\n${rules}\n}` : rules);
  }
  if (look.css?.trim() && checkCss(look.css) === null) parts.push(look.css);
  return parts.join("\n");
}

/** CSS for the given pages of a document (the store layout passes site, header, top bar and footer; each page its own key). */
export function documentCss(doc: LookDocument, pages: readonly PageKey[]): string {
  return pages
    .map((p) => (p === "site" ? [tokensCss(doc.tokens), globalCss(doc.global), pageCss(p, doc.pages[p])].filter(Boolean).join("\n") : pageCss(p, doc.pages[p])))
    .filter(Boolean)
    .join("\n");
}

/** Pages whose look a page key shows: the layout's parts plus the page itself. */
export function pagesShownWith(page: PageKey): PageKey[] {
  const def = LOOK_PAGES.find((p) => p.key === page);
  if (!def) return [];
  if (def.layout === "plain") return ["site", page];
  if (def.group === "layout") return ["site", "header", "topbar", "footer"];
  return ["site", "header", "topbar", "footer", page];
}
