import { RICH_LIMITS, safeHref, type RichBlock, type RichText, type Run } from "@/modules/pagebuilder/domain/rich-text";

/**
 * Reads text edited in place in the preview back into builder rich text.
 * Only text, bold / italic / underline / strike, links with safe addresses,
 * paragraphs, headings, quotes and lists are kept; everything else becomes
 * plain text. Runs in the browser.
 */

type Marks = Omit<Run, "t">;

function runsOf(el: Node, marks: Marks, out: Run[]) {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3) {
      const t = (child.textContent ?? "").replace(/\s+/g, " ");
      if (t) out.push({ t, ...marks });
      continue;
    }
    if (child.nodeType !== 1) continue;
    const e = child as HTMLElement;
    const tag = e.tagName.toLowerCase();
    if (tag === "br") {
      out.push({ t: "\n", ...marks });
      continue;
    }
    const next: Marks = { ...marks };
    if (tag === "b" || tag === "strong" || Number(e.style.fontWeight) >= 600) next.b = true;
    if (tag === "i" || tag === "em") next.i = true;
    if (tag === "u") next.u = true;
    if (tag === "s" || tag === "strike" || tag === "del") next.s = true;
    if (tag === "a") {
      const href = safeHref(e.getAttribute("href") ?? "");
      if (href) next.href = href;
    }
    runsOf(e, next, out);
  }
}

/** Joins neighbouring runs with the same marks and trims the ends. */
function tidy(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && last.b === r.b && last.i === r.i && last.u === r.u && last.s === r.s && last.href === r.href) last.t += r.t;
    else out.push({ ...r });
  }
  if (out[0]) out[0].t = out[0].t.trimStart();
  if (out.length) out[out.length - 1]!.t = out[out.length - 1]!.t.trimEnd();
  return out
    .filter((r) => r.t.length > 0)
    .map((r) => {
      const clean: Run = { t: r.t.slice(0, RICH_LIMITS.text) };
      if (r.b) clean.b = true;
      if (r.i) clean.i = true;
      if (r.u) clean.u = true;
      if (r.s) clean.s = true;
      if (r.href) clean.href = r.href;
      return clean;
    })
    .slice(0, RICH_LIMITS.runs);
}

const BLOCKS: Record<string, "p" | "h2" | "h3" | "h4" | "quote"> = { p: "p", div: "p", h1: "h2", h2: "h2", h3: "h3", h4: "h4", h5: "h4", h6: "h4", blockquote: "quote" };

export function richFromDom(root: HTMLElement): RichText {
  const blocks: RichBlock[] = [];
  let loose: Run[] = [];
  const flush = () => {
    const c = tidy(loose);
    if (c.length) blocks.push({ k: "p", c });
    loose = [];
  };
  for (const child of Array.from(root.childNodes)) {
    const tag = child.nodeType === 1 ? (child as HTMLElement).tagName.toLowerCase() : "";
    if (tag === "ul" || tag === "ol") {
      flush();
      const items = Array.from((child as HTMLElement).children)
        .filter((li) => li.tagName.toLowerCase() === "li")
        .map((li) => {
          const r: Run[] = [];
          runsOf(li, {}, r);
          return tidy(r);
        })
        .filter((r) => r.length > 0)
        .slice(0, RICH_LIMITS.items);
      if (items.length) blocks.push({ k: tag, items });
    } else if (BLOCKS[tag]) {
      flush();
      const r: Run[] = [];
      runsOf(child, {}, r);
      const c = tidy(r);
      if (c.length) blocks.push({ k: BLOCKS[tag]!, c });
    } else if (child.nodeType === 3 || child.nodeType === 1) {
      const wrap = document.createElement("span");
      wrap.appendChild(child.cloneNode(true));
      runsOf(wrap, {}, loose);
    }
  }
  flush();
  return blocks.slice(0, RICH_LIMITS.blocks);
}
