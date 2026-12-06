import type { FromPreview, TextSwap, ToPreview } from "./preview-protocol";

/**
 * Runs inside the page appearance editor's preview frame. It only:
 * - swaps the published look's <style> elements for the draft CSS the editor
 *   sends (put in a <style> element as text, never as markup);
 * - shows changed wording by replacing matching text nodes and a few text
 *   attributes (textContent / setAttribute, never innerHTML);
 * - outlines the selected element and, in pick mode, reports which known
 *   element was clicked.
 * Messages are taken only from the parent window on this same origin.
 */

const ATTRS = ["placeholder", "aria-label", "title", "alt"] as const;
const BRAND = "#c65a19";

type Target = { get(): string; set(v: string): void };

function placeholderRegex(pattern: string): { re: RegExp; names: string[] } {
  const names: string[] = [];
  const parts = pattern.split(/(\{[A-Za-z0-9_]+\})/);
  const body = parts
    .map((part) => {
      const m = /^\{([A-Za-z0-9_]+)\}$/.exec(part);
      if (m) {
        names.push(m[1]!);
        return "([\\s\\S]+?)";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return { re: new RegExp(`^${body}$`), names };
}

const fill = (pattern: string, args: Record<string, string>) => pattern.replace(/\{([A-Za-z0-9_]+)\}/g, (_, k: string) => args[k] ?? "");

export function startPreviewBridge(): () => void {
  const origin = window.location.origin;
  const post = (msg: FromPreview) => window.parent.postMessage(msg, origin);
  let state: ToPreview | null = null;

  // Text the server rendered, per text node / attribute that the preview changed.
  const nodeOriginal = new WeakMap<Text, string>();
  const attrOriginal = new WeakMap<Element, Map<string, string>>();

  let draftStyle: HTMLStyleElement | null = null;
  const nonce = Array.from(document.scripts).find((s) => s.nonce)?.nonce ?? "";

  function applyCss(css: string) {
    for (const el of document.querySelectorAll<HTMLStyleElement>("style[data-look-css]")) el.media = "not all";
    if (!draftStyle || !draftStyle.isConnected) {
      draftStyle = document.createElement("style");
      if (nonce) draftStyle.nonce = nonce;
      draftStyle.dataset.lookDraft = "";
      document.head.appendChild(draftStyle);
    }
    if (draftStyle.textContent !== css) draftStyle.textContent = css;
  }

  function swapped(original: string, swaps: { re: RegExp; names: string[]; to: string }[]): string | null {
    const trimmed = original.trim();
    if (!trimmed) return null;
    for (const s of swaps) {
      const m = s.re.exec(trimmed);
      if (!m) continue;
      const args = Object.fromEntries(s.names.map((n, i) => [n, m[i + 1] ?? ""]));
      const lead = original.slice(0, original.indexOf(trimmed));
      const tail = original.slice(original.indexOf(trimmed) + trimmed.length);
      return lead + fill(s.to, args) + tail;
    }
    return null;
  }

  function applyTexts(texts: TextSwap[]) {
    const swaps = texts.filter((t) => t.from && t.from !== t.to).map((t) => ({ ...placeholderRegex(t.from), to: t.to }));
    const visit = (target: Target, original: string, remember: (v: string | null) => void) => {
      const next = swaps.length ? swapped(original, swaps) : null;
      if (next === null) {
        if (target.get() !== original) target.set(original);
        remember(null);
      } else {
        remember(original);
        if (target.get() !== next) target.set(next);
      }
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest("script,style,[data-look-overlay],[contenteditable]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const node = n;
      const original = nodeOriginal.get(node) ?? node.data;
      visit(
        { get: () => node.data, set: (v) => (node.data = v) },
        original,
        (v) => {
          if (v === null) nodeOriginal.delete(node);
          else nodeOriginal.set(node, v);
          // The page builder's canvas edits wording in place and needs the text the page was drawn with.
          const parent = node.parentElement;
          if (parent && parent.childNodes.length === 1) {
            if (v === null) parent.removeAttribute("data-look-from");
            else parent.setAttribute("data-look-from", v);
          }
        },
      );
    }
    for (const attr of ATTRS) {
      for (const el of document.body.querySelectorAll(`[${attr}]`)) {
        const map = attrOriginal.get(el) ?? new Map<string, string>();
        const original = map.get(attr) ?? el.getAttribute(attr) ?? "";
        visit(
          { get: () => el.getAttribute(attr) ?? "", set: (v) => el.setAttribute(attr, v) },
          original,
          (v) => {
            if (v === null) map.delete(attr);
            else map.set(attr, v);
            attrOriginal.set(el, map);
          },
        );
      }
    }
  }

  // Outline of the selected / hovered element ---------------------------------------------------
  const box = (color: string, dashed: boolean) => {
    const el = document.createElement("div");
    el.dataset.lookOverlay = "";
    el.style.cssText = `position:fixed;pointer-events:none;z-index:2147483646;border:2px ${dashed ? "dashed" : "solid"} ${color};border-radius:4px;display:none;transition:all 120ms ease-out`;
    const tag = document.createElement("span");
    tag.style.cssText = `position:absolute;inset-block-start:-24px;inset-inline-start:-2px;background:${color};color:#fff;font:600 12px/22px Vazirmatn Variable,Tahoma,sans-serif;padding:0 8px;border-radius:4px;white-space:nowrap`;
    el.appendChild(tag);
    document.body.appendChild(el);
    return { el, tag };
  };
  const selectedBox = box(BRAND, false);
  const hoverBox = box("#17191c", true);
  let hovered: Element | null = null;

  const place = (b: { el: HTMLElement; tag: HTMLElement }, target: Element | null, label: string) => {
    if (!target) {
      b.el.style.display = "none";
      return;
    }
    const r = target.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      b.el.style.display = "none";
      return;
    }
    Object.assign(b.el.style, { display: "block", top: `${r.top - 2}px`, left: `${r.left - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
    b.tag.textContent = label;
  };

  const elementAt = (node: Element | null): { key: string; label: string; el: Element } | null => {
    if (!state || !node) return null;
    let best: { key: string; label: string; el: Element } | null = null;
    for (const def of state.elements) {
      let el: Element | null = null;
      try {
        el = node.closest(def.selector);
      } catch {
        continue;
      }
      if (el && (!best || best.el.contains(el))) best = { key: def.key, label: def.label, el };
    }
    return best;
  };

  const refreshOutlines = () => {
    const sel = state?.selected ? state.elements.find((e) => e.key === state!.selected) : undefined;
    let target: Element | null = null;
    if (sel) {
      try {
        target = document.querySelector(sel.selector);
      } catch {
        target = null;
      }
    }
    place(selectedBox, target, sel?.label ?? "");
    const hov = state?.pick ? elementAt(hovered) : null;
    place(hoverBox, hov && hov.el !== target ? hov.el : null, hov?.label ?? "");
  };

  const onMove = (e: MouseEvent) => {
    hovered = e.target instanceof Element ? e.target : null;
    if (state?.pick) refreshOutlines();
  };
  const onClick = (e: MouseEvent) => {
    if (!state?.pick) return;
    e.preventDefault();
    e.stopPropagation();
    const hit = elementAt(e.target instanceof Element ? e.target : null);
    if (hit) post({ type: "clicksp-look:pick", key: hit.key });
  };

  function apply() {
    if (!state) return;
    applyCss(state.css);
    applyTexts(state.texts);
    document.documentElement.style.cursor = state.pick ? "crosshair" : "";
    refreshOutlines();
  }

  const onMessage = (e: MessageEvent) => {
    if (e.origin !== origin || e.source !== window.parent) return;
    const data = e.data as ToPreview | null;
    if (!data || data.type !== "clicksp-look:update" || typeof data.css !== "string" || !Array.isArray(data.texts) || !Array.isArray(data.elements)) return;
    state = data;
    apply();
  };

  // Re-apply after React renders new content (client navigation, opened panels).
  let pending = 0;
  const observer = new MutationObserver((records) => {
    if (records.every((r) => r.target instanceof Element && (r.target.closest("[data-look-overlay]") || r.target === draftStyle))) return;
    if (pending) return;
    pending = window.setTimeout(() => {
      pending = 0;
      if (state) {
        observer.disconnect();
        apply();
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      }
    }, 120);
  });

  let lastPath = window.location.pathname;
  const pathTimer = window.setInterval(() => {
    if (window.location.pathname !== lastPath) {
      lastPath = window.location.pathname;
      post({ type: "clicksp-look:ready", path: lastPath });
    }
    refreshOutlines();
  }, 400);

  window.addEventListener("message", onMessage);
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("click", onClick, true);
  window.addEventListener("scroll", refreshOutlines, { passive: true, capture: true });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  post({ type: "clicksp-look:ready", path: lastPath });

  return () => {
    window.removeEventListener("message", onMessage);
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("scroll", refreshOutlines, true);
    observer.disconnect();
    window.clearInterval(pathTimer);
    window.clearTimeout(pending);
    selectedBox.el.remove();
    hoverBox.el.remove();
    draftStyle?.remove();
  };
}
