import { checkCss } from "@/modules/appearance/domain/document";
import { safeHref } from "./rich-text";

/**
 * Allow-list HTML for the "Custom HTML block" element, which is shown on the
 * page itself (scripts belong in the isolated "HTML / custom code" element).
 *
 * The input is never passed through: it is read as a stream of tags and
 * text, and new markup is written from it with only the tags and attributes
 * below. Text is escaped; unknown tags are dropped (their text kept); the
 * contents of script, style, iframe and similar elements are dropped whole;
 * comments, doctype and processing instructions are dropped; links and
 * pictures keep only safe addresses; style attributes must pass checkCss.
 * Run on save (the stored HTML is the clean HTML) and again on render.
 */

const ALLOWED = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "code", "del", "div", "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li", "mark", "ol", "p", "pre", "q", "s", "section", "small", "span", "strong", "sub", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul", "article", "aside", "header", "footer", "nav", "dl", "dt", "dd", "time",
]);
const VOID = new Set(["br", "hr", "img"]);
/** Elements dropped together with everything inside them. */
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "noscript", "template", "textarea", "title", "svg", "math", "select", "frame", "frameset", "noembed", "xmp", "plaintext", "head"]);
const GLOBAL_ATTRS = new Set(["class", "id", "title", "dir", "lang", "role", "style"]);
const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height", "loading"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  ol: new Set(["start", "reversed"]),
  time: new Set(["datetime"]),
};

export const HTML_LIMIT = 50_000;

const escapeText = (s: string) => s.replace(/&(?![a-zA-Z]{2,10};|#\d{1,6};|#x[0-9a-fA-F]{1,6};)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Undoes the character references a browser would decode in an attribute, so address checks see the real value. */
function decodeAttr(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, h: string) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
    .replace(/&#(\d{1,7});?/g, (_, d: string) => String.fromCodePoint(Math.min(parseInt(d, 10), 0x10ffff)))
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function cleanAttr(tag: string, name: string, raw: string): string | null {
  // data-pb-* belongs to the builder (actions, preview selection, header / footer regions).
  const allowed = GLOBAL_ATTRS.has(name) || TAG_ATTRS[tag]?.has(name) || (/^data-[a-z0-9-]{1,40}$/.test(name) && !name.startsWith("data-pb")) || /^aria-[a-z]{1,30}$/.test(name);
  if (!allowed) return null;
  const value = decodeAttr(raw);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) return null;
  if (name === "href") return safeHref(value);
  if (name === "src") return /^\/(?!\/)[A-Za-z0-9._~\-/%]*$/.test(value) && !value.includes("..") ? value : null;
  if (name === "style") return checkCss(value) === null && !/[{}]/.test(value) ? value : null;
  if (name === "target") return value === "_blank" || value === "_self" ? value : null;
  if (name === "class") return value.replace(/[^\w\s-]/g, "").slice(0, 300);
  if (name === "id") return /^[A-Za-z][\w-]{0,60}$/.test(value) ? value : null;
  return value.slice(0, 500);
}

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<![\s\S]*?(?:>|$)|<\?[\s\S]*?(?:>|$)|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?\s*>|<|[^<]+/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** Clean HTML from any input (see the module comment). */
export function sanitizeHtml(input: string): string {
  const html = input.slice(0, HTML_LIMIT);
  const out: string[] = [];
  const open: string[] = [];
  let dropping: string | null = null;
  for (const m of html.matchAll(TOKEN)) {
    const token = m[0];
    const name = m[1]?.toLowerCase();
    const closing = token.startsWith("</");
    if (dropping) {
      if (name === dropping && closing) dropping = null;
      continue;
    }
    if (!name) {
      // Text (or a lone "<", comment, doctype): text is escaped, the rest dropped.
      if (token === "<") out.push("&lt;");
      else if (!token.startsWith("<")) out.push(escapeText(token));
      continue;
    }
    if (DROP_WITH_CONTENT.has(name)) {
      if (!closing && !token.endsWith("/>")) dropping = name;
      continue;
    }
    if (!ALLOWED.has(name)) continue;
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    const attrs: string[] = [];
    let target = false;
    for (const a of (m[2] ?? "").matchAll(ATTR)) {
      const attr = a[1]!.toLowerCase();
      if (attr.startsWith("on")) continue;
      const value = cleanAttr(name, attr, a[2] ?? a[3] ?? a[4] ?? "");
      if (value === null) continue;
      if (attr === "target" && value === "_blank") target = true;
      if (attr === "rel") continue;
      attrs.push(`${attr}="${escapeAttr(value)}"`);
    }
    if (name === "a" && target) attrs.push('rel="noopener noreferrer"');
    if (name === "img" && !attrs.some((a) => a.startsWith("src="))) continue;
    out.push(`<${name}${attrs.length ? ` ${attrs.join(" ")}` : ""}>`);
    if (!VOID.has(name)) open.push(name);
  }
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join("");
}
