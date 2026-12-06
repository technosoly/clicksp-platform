import { z } from "zod";

/**
 * Rich text of the page builder (Text Editor, tabs, accordion...): a small
 * tree of paragraphs, headings, quotes and lists made of text runs with
 * bold / italic / underline / strike and links. Stored as data and rendered
 * as React elements, so nothing in it can become markup or script.
 */

export const RICH_LIMITS = { blocks: 200, runs: 200, text: 5_000, items: 100 } as const;

/** A link: a site path, an anchor on the page, or an http(s), mailto or tel address. */
export const Href = z
  .string()
  .max(500)
  .refine((h) => safeHref(h) !== null, "href");

export function safeHref(href: string): string | null {
  const h = href.trim();
  if (!h || /[\u0000-\u001F\u007F\s<>"'`]/.test(h)) return null;
  if (/^#[A-Za-z][\w-]{0,60}$/.test(h)) return h;
  if (/^\/(?!\/)/.test(h) && !h.includes("\\")) return h;
  if (/^https?:\/\/[^/?#]+/i.test(h)) return h;
  if (/^mailto:[^\s]+@[^\s]+$/i.test(h)) return h;
  if (/^tel:\+?[0-9-]{3,20}$/.test(h)) return h;
  return null;
}

export const Run = z
  .object({
    t: z.string().max(RICH_LIMITS.text),
    b: z.boolean().optional(),
    i: z.boolean().optional(),
    u: z.boolean().optional(),
    s: z.boolean().optional(),
    href: Href.optional(),
  })
  .strict();
export type Run = z.infer<typeof Run>;

const Runs = z.array(Run).max(RICH_LIMITS.runs);

export const RichBlock = z.discriminatedUnion("k", [
  z.object({ k: z.enum(["p", "h2", "h3", "h4", "quote"]), c: Runs }).strict(),
  z.object({ k: z.enum(["ul", "ol"]), items: z.array(Runs).max(RICH_LIMITS.items) }).strict(),
]);
export type RichBlock = z.infer<typeof RichBlock>;

export const RichText = z.array(RichBlock).max(RICH_LIMITS.blocks);
export type RichText = z.infer<typeof RichText>;

/** Plain text as one paragraph per line. */
export function richFromPlain(text: string): RichText {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ k: "p" as const, c: [{ t: line }] }));
}

/** The text of rich text, for search, summaries and the layers panel. */
export function richToPlain(blocks: RichText): string {
  return blocks
    .map((b) => ("c" in b ? b.c.map((r) => r.t).join("") : b.items.map((runs) => runs.map((r) => r.t).join("")).join("\n")))
    .join("\n");
}
