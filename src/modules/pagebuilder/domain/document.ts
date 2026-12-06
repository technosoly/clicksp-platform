import { z } from "zod";
import { checkCss } from "@/modules/appearance/domain/document";
import { elementDef, LText } from "./elements";
import { sanitizeHtml } from "./html";
import { Href } from "./rich-text";
import { HoverStyle, Responsive } from "./style";

/**
 * A page builder document: the tree of elements of one page (or of the
 * header or footer), plus the page's own settings (SEO wording, whether the
 * site header and footer show, custom CSS). Stored as JSON (builder_pages
 * draft, builder_page_revisions when published) and validated here on every
 * save and again when it is read for rendering.
 *
 * Pure: shared by the server and the editor.
 */

export const DOC_LIMITS = { nodes: 2_000, depth: 14, bytes: 1_500_000, css: 20_000, nodeCss: 5_000 } as const;

export const NODE_ID = /^[a-z0-9]{6,16}$/;
const Anchor = z.string().regex(/^[A-Za-z][\w-]{0,60}$/);

export const Action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("link"), href: Href, newTab: z.boolean().optional() }).strict(),
  z.object({ kind: z.literal("scroll"), target: Anchor }).strict(),
  z.object({ kind: z.literal("toggle"), target: Anchor }).strict(),
  z.object({ kind: z.literal("copy"), text: z.string().min(1).max(500) }).strict(),
]);
export type Action = z.infer<typeof Action>;

export type Node = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  style?: Responsive;
  hover?: HoverStyle;
  hide?: { desktop?: boolean; tablet?: boolean; mobile?: boolean };
  css?: string;
  attrs?: { id?: string; className?: string };
  action?: Action;
  /** Shown name in the layers panel. */
  label?: string;
  children?: Node[];
};

export const NodeSchema: z.ZodType<Node> = z.lazy(() =>
  z
    .object({
      id: z.string().regex(NODE_ID),
      type: z.string().max(40),
      props: z.record(z.string(), z.unknown()),
      style: Responsive.optional(),
      hover: HoverStyle.optional(),
      hide: z.object({ desktop: z.boolean(), tablet: z.boolean(), mobile: z.boolean() }).partial().strict().optional(),
      css: z.string().max(DOC_LIMITS.nodeCss).optional(),
      attrs: z.object({ id: Anchor.optional(), className: z.string().max(200).regex(/^[\w\s-]*$/).optional() }).strict().optional(),
      action: Action.optional(),
      label: z.string().max(80).optional(),
      children: z.array(NodeSchema).max(500).optional(),
    })
    .strict(),
);

export const PageSettings = z
  .object({
    header: z.enum(["show", "hide"]),
    footer: z.enum(["show", "hide"]),
    seoTitle: LText,
    seoDescription: LText,
    noindex: z.boolean(),
    css: z.string().max(DOC_LIMITS.css),
  })
  .partial()
  .strict();
export type PageSettings = z.infer<typeof PageSettings>;

export const BuilderDocument = z.object({ v: z.literal(1), nodes: z.array(NodeSchema).max(500), settings: PageSettings }).strict();
export type BuilderDocument = { v: 1; nodes: Node[]; settings: PageSettings };

export const emptyDocument = (nodes: Node[] = []): BuilderDocument => ({ v: 1, nodes, settings: {} });

export type DocProblem = { path: string; problem: string };

/** Every node, depth first, with its depth. */
export function* walk(nodes: readonly Node[], depth = 1): Generator<{ node: Node; depth: number }> {
  for (const node of nodes) {
    yield { node, depth };
    if (node.children) yield* walk(node.children, depth + 1);
  }
}

/**
 * Validates a document: the schema, known element types with valid
 * settings, children only inside containers, unique ids, limits, built-in
 * parts only where the page offers them (each once), and checked CSS.
 * Returns a cleaned copy (custom HTML blocks sanitized).
 */
export function validateDocument(input: unknown, natives: readonly string[]): { document: BuilderDocument } | { error: DocProblem } {
  let size: number;
  try {
    size = JSON.stringify(input ?? null).length;
  } catch {
    return { error: { path: "", problem: "invalid" } };
  }
  if (size > DOC_LIMITS.bytes) return { error: { path: "", problem: "too_large" } };
  const parsed = BuilderDocument.safeParse(input);
  if (!parsed.success) return { error: { path: parsed.error.issues[0]?.path.join(".") ?? "", problem: "invalid" } };
  const doc = structuredClone(parsed.data) as BuilderDocument;
  if (doc.settings.css && checkCss(doc.settings.css) !== null) return { error: { path: "settings.css", problem: "css" } };
  const ids = new Set<string>();
  const usedNatives = new Set<string>();
  let count = 0;
  for (const { node, depth } of walk(doc.nodes)) {
    const at = `node:${node.id}`;
    if (++count > DOC_LIMITS.nodes) return { error: { path: at, problem: "too_many" } };
    if (depth > DOC_LIMITS.depth) return { error: { path: at, problem: "too_deep" } };
    if (ids.has(node.id)) return { error: { path: at, problem: "duplicate_id" } };
    ids.add(node.id);
    const def = elementDef(node.type);
    if (!def) return { error: { path: at, problem: "unknown_type" } };
    const props = def.props.safeParse(node.props);
    if (!props.success) return { error: { path: `${at}.${props.error.issues[0]?.path.join(".") ?? ""}`, problem: "invalid_props" } };
    node.props = props.data;
    if (node.children && !def.container) return { error: { path: at, problem: "not_container" } };
    if (node.type === "native") {
      const key = String(node.props.key);
      if (!natives.includes(key) || usedNatives.has(key)) return { error: { path: at, problem: "native" } };
      usedNatives.add(key);
    }
    if (node.type === "customHtml") node.props = { ...node.props, html: sanitizeHtml(String(node.props.html ?? "")) };
    if (node.css && checkCss(node.css) !== null) return { error: { path: at, problem: "css" } };
  }
  return { document: doc };
}

/** A stored document for rendering, or null when it no longer validates (the caller falls back to the page's default). */
export function readDocument(value: unknown, natives: readonly string[]): BuilderDocument | null {
  const r = validateDocument(value, natives);
  return "document" in r ? r.document : null;
}

/** The code inside a document (custom HTML and scripts, custom CSS): saving a change to it needs appearance.code. */
export function codeOf(doc: BuilderDocument): string {
  const parts: [string, string, string][] = [["", "page", doc.settings.css ?? ""]];
  for (const { node } of walk(doc.nodes)) {
    if (node.css) parts.push([node.id, "css", node.css]);
    if (node.type === "html") parts.push([node.id, "html", String(node.props.code ?? "")]);
    if (node.type === "customHtml") parts.push([node.id, "block", String(node.props.html ?? "")]);
  }
  return JSON.stringify(parts.sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : x[0] + x[1] > y[0] + y[1] ? 1 : 0)));
}
