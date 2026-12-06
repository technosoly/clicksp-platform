import { checkCss } from "@/modules/appearance/domain/document";
import { walk, type BuilderDocument, type Node } from "./document";
import { elementDef } from "./elements";
import { declarations, DEVICES, hoverDeclarations, MEDIA, ONLY, scopedCss, type Device, type StyleProp } from "./style";

/**
 * A builder document as CSS: one class per element (.pb-<id>), desktop
 * values first, then tablet and phone values in media queries (so smaller
 * screens inherit what they don't change), hover rules, visibility per
 * screen size and the checked custom CSS of elements and of the page.
 * Selectors are made here from node ids ([a-z0-9] only); values come only
 * from validated styles.
 */

export const nodeClass = (id: string) => `pb-${id}`;

/** In the editor, elements hidden on the previewed screen size stay visible but faded, so they can still be selected. */
export type CssMode = "site" | "editor";

function nodeRules(node: Node, mode: CssMode): { byMedia: Record<Device, string[]>; extra: string[] } {
  const def = elementDef(node.type);
  const self = `.${nodeClass(node.id)}`;
  const innerSel = `${self}>.pb-in,${self}>a>.pb-in`;
  const inner = new Set<StyleProp>(def?.inner ?? []);
  const outer = new Set<StyleProp>();
  const byMedia: Record<Device, string[]> = { desktop: [], tablet: [], mobile: [] };
  const extra: string[] = [];
  for (const d of DEVICES) {
    const s = node.style?.[d];
    if (!s) continue;
    if (inner.size) {
      for (const k of Object.keys(s) as StyleProp[]) if (!inner.has(k)) outer.add(k);
      const o = declarations(s, outer);
      const i = declarations(s, inner);
      if (o.length) byMedia[d].push(`${self}{${o.join(";")}}`);
      if (i.length) byMedia[d].push(`${innerSel}{${i.join(";")}}`);
    } else {
      const o = declarations(s);
      if (o.length) byMedia[d].push(`${self}{${o.join(";")}}`);
    }
  }
  if (node.hover) {
    const h = hoverDeclarations(node.hover);
    if (h.length) extra.push(inner.size ? `${self}:hover>.pb-in,${self}:hover>a>.pb-in{${h.join(";")}}` : `${self}:hover{${h.join(";")}}`);
  }
  for (const d of DEVICES) {
    if (!node.hide?.[d]) continue;
    const rule = mode === "site" ? `${self}{display:none!important}` : `${self}{opacity:.35;outline:1px dashed #9aa0a6;outline-offset:-1px}`;
    extra.push(`@media ${ONLY[d]}{${rule}}`);
  }
  if (node.css) {
    const css = scopedCss(node.css, self);
    if (css) extra.push(css);
  }
  return { byMedia, extra };
}

export function documentCss(doc: BuilderDocument, mode: CssMode = "site"): string {
  const byMedia: Record<Device, string[]> = { desktop: [], tablet: [], mobile: [] };
  const extra: string[] = [];
  for (const { node } of walk(doc.nodes)) {
    const r = nodeRules(node, mode);
    for (const d of DEVICES) byMedia[d].push(...r.byMedia[d]);
    extra.push(...r.extra);
  }
  const parts: string[] = [];
  for (const d of DEVICES) {
    if (!byMedia[d].length) continue;
    const rules = byMedia[d].join("\n");
    parts.push(MEDIA[d] ? `@media ${MEDIA[d]}{\n${rules}\n}` : rules);
  }
  parts.push(...extra);
  if (doc.settings.css?.trim() && checkCss(doc.settings.css) === null) parts.push(doc.settings.css);
  if (doc.settings.header === "hide") parts.push('[data-pb-region="header"]{display:none!important}');
  if (doc.settings.footer === "hide") parts.push('[data-pb-region="footer"]{display:none!important}');
  return parts.join("\n");
}
