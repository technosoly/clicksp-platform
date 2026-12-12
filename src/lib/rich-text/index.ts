/**
 * Product description markup: a tiny, text-only format, never HTML.
 *
 * - A line that starts with "•" (or "- ") is a dot point, "★" (or "* ") a star
 *   point. Points in a row make one list.
 * - [sm]…[/sm], [lg]…[/lg] and [xl]…[/xl] make text smaller, bigger or much
 *   bigger, in the site's own font. A size stays within its line.
 * - Every other character, emojis included, is plain text. A blank line
 *   starts a new paragraph.
 *
 * Text written before this format (plain lines) reads the same. Nothing here
 * builds HTML: the renderer (src/components/rich-text.tsx) turns the parsed
 * tree into React elements, which escape all text, so markup in a description
 * can't inject tags, attributes, scripts or styles. `sanitizeDescription`
 * rewrites what admins save into the canonical form; `descriptionToPlainText`
 * gives text without marks for meta descriptions, JSON-LD and messenger posts.
 */

/** Characters a description may hold, marks included (product_translations.short_description). */
export const DESCRIPTION_MAX = 3000;

export const TEXT_SIZES = ["sm", "lg", "xl"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const DOT = "•";
export const STAR = "★";
export type Bullet = "dot" | "star";

export type Inline = { type: "text"; text: string } | { type: "size"; size: TextSize; children: Inline[] };

export type Block =
  | { type: "paragraph"; lines: Inline[][] }
  | { type: "list"; bullet: Bullet; items: Inline[][] };

/** Sizes may sit inside each other this deep; deeper marks are dropped. */
const MAX_DEPTH = 3;
const TAG = /\[(\/?)(sm|lg|xl)\]/g;
const LEADING_CLOSERS = /^(?:[ \t]*\[\/(?:sm|lg|xl)\])+/;

/** Control characters other than tab and line feed, and the bidi overrides that can scramble a line. */
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩﻿]/g;

function lineBullet(line: string): { bullet: Bullet | null; rest: string } {
  const m = /^[ \t]*(•|·|- |-$|★|\* |\*$)[ \t]*/u.exec(line);
  if (!m) return { bullet: null, rest: line };
  const mark = m[1]!.trim();
  return { bullet: mark === "★" || mark === "*" ? "star" : "dot", rest: line.slice(m[0].length) };
}

/** Parses one line's text and size marks. Unknown or unmatched marks are dropped; open ones close at the line's end. */
export function parseInline(line: string): Inline[] {
  const root: Inline[] = [];
  const stack: { size: TextSize; children: Inline[] }[] = [];
  const current = () => (stack.length > 0 ? stack[stack.length - 1]!.children : root);
  const pushText = (text: string) => {
    if (!text) return;
    const list = current();
    const last = list[list.length - 1];
    if (last?.type === "text") last.text += text;
    else list.push({ type: "text", text });
  };
  let at = 0;
  for (const m of line.matchAll(TAG)) {
    pushText(line.slice(at, m.index));
    at = m.index + m[0].length;
    const size = m[2] as TextSize;
    if (m[1] === "") {
      if (stack.length >= MAX_DEPTH) continue;
      const node: Inline = { type: "size", size, children: [] };
      current().push(node);
      stack.push(node);
    } else {
      const open = stack.map((s) => s.size).lastIndexOf(size);
      if (open >= 0) stack.length = open; // closes it and anything opened inside it
    }
  }
  pushText(line.slice(at));
  return prune(root);
}

/** Drops empty size marks. */
function prune(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    if (n.type === "text") {
      if (n.text) out.push(n);
      continue;
    }
    const children = prune(n.children);
    if (children.length > 0) out.push({ ...n, children });
  }
  return out;
}

const isBlank = (inline: Inline[]) => inline.every((n) => n.type === "text" && n.text.trim() === "");

/** Parses a whole description into paragraphs and lists. */
export function parseDescription(input: string | null | undefined): Block[] {
  const lines = (input ?? "").replace(/\r\n?/g, "\n").replace(UNSAFE_CHARS, "").split("\n");
  const blocks: Block[] = [];
  let paragraph: Inline[][] | null = null;
  let list: { bullet: Bullet; items: Inline[][] } | null = null;
  const close = () => {
    if (paragraph) blocks.push({ type: "paragraph", lines: paragraph });
    if (list) blocks.push({ type: "list", ...list });
    paragraph = null;
    list = null;
  };
  for (const line of lines) {
    // A closing mark at the start closes nothing: drop it, so "[/lg]• x" is a point now and after saving.
    const raw = line.replace(LEADING_CLOSERS, "");
    const { bullet, rest } = lineBullet(raw);
    const inline = parseInline(bullet ? rest.trimEnd() : raw.trim());
    if (bullet) {
      if (isBlank(inline)) continue;
      if (!list || list.bullet !== bullet) close();
      list ??= { bullet, items: [] };
      list.items.push(inline);
    } else if (isBlank(inline)) {
      close();
    } else {
      if (list) close();
      paragraph ??= [];
      paragraph.push(inline);
    }
  }
  close();
  return blocks;
}

/** Paragraphs are set apart by a blank line; a list starts or ends on the next line. */
function joinBlocks(blocks: Block[], text: (b: Block) => string): string {
  return blocks.map((b, i) => (i === 0 ? "" : b.type === "list" || blocks[i - 1]!.type === "list" ? "\n" : "\n\n") + text(b)).join("");
}

function inlineToMarkup(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === "text" ? n.text : `[${n.size}]${inlineToMarkup(n.children)}[/${n.size}]`)).join("");
}

function inlineToText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === "text" ? n.text : inlineToText(n.children))).join("");
}

/**
 * The canonical form of a description, as it is saved: unsafe characters
 * removed, size marks balanced (stray ones dropped), points written with "•"
 * or "★", spaces at line ends and extra blank lines removed.
 */
export function sanitizeDescription(input: string | null | undefined): string {
  return joinBlocks(parseDescription(input), (b) =>
    b.type === "paragraph"
      ? b.lines.map((l) => inlineToMarkup(l).trimEnd()).join("\n")
      : b.items.map((i) => `${b.bullet === "star" ? STAR : DOT} ${inlineToMarkup(i).trim()}`).join("\n"),
  );
}

/**
 * The description without marks. Lines keep their "•"/"★" points; with
 * `oneLine` (meta description, JSON-LD) everything joins into one line without
 * the points.
 */
export function descriptionToPlainText(input: string | null | undefined, options: { oneLine?: boolean } = {}): string {
  const blocks = parseDescription(input);
  if (options.oneLine) {
    return blocks
      .flatMap((b) => (b.type === "paragraph" ? b.lines : b.items))
      .map((l) => inlineToText(l).trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return joinBlocks(blocks, (b) =>
    b.type === "paragraph"
      ? b.lines.map((l) => inlineToText(l).trim()).join("\n")
      : b.items.map((i) => `${b.bullet === "star" ? STAR : DOT} ${inlineToText(i).trim()}`).join("\n"),
  );
}
