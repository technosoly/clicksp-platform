"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Menu } from "@/modules/appearance/domain/document";
import { documentCss } from "@/modules/pagebuilder/domain/css";
import { walk, type BuilderDocument, type Node } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import { findNode, isInside, locate } from "@/modules/pagebuilder/domain/tree";
import { BuilderNodes, type RenderCtx } from "../render/nodes";
import { storeKey, type CanvasLabels, type DropTarget, type FromCanvas, type ToCanvas } from "./protocol";
import { richFromDom } from "./rich-dom";
import { renderStoreElements } from "./store-action";

/**
 * The page builder's canvas, inside the builder's preview frame: draws the
 * edited document with the same renderer as the published page, and lets the
 * Super Admin select, drag, and edit text in place. Every change is sent to
 * the builder (the parent window, same origin only), which owns the document
 * and sends it back. Visitors never load this: the store pages render it only
 * for a signed-in Super Admin opening the page in the builder's frame.
 */

type Props = {
  pageId: string;
  initial: BuilderDocument;
  menus: readonly Menu[];
  natives: Readonly<Record<string, ReactNode>>;
  initialStore: Readonly<Record<string, ReactNode>>;
  locale: "fa" | "en";
  productSlug: string | null;
  labels: RenderCtx["labels"];
  nonce?: string;
};

const BRAND = "#c65a19";
const EDITOR_CSS = `
[data-pb-canvas] [data-pb-children]:empty{min-height:72px;outline:1px dashed #b8bcc2;outline-offset:-4px;border-radius:6px}
[data-pb-canvas] [data-pb-id]{cursor:default}
[data-pb-canvas] [contenteditable]{outline:2px solid ${BRAND};outline-offset:2px;cursor:text}
html[data-pb-moving] [data-pb-canvas] iframe{pointer-events:none}
html[data-pb-moving],html[data-pb-moving] *{cursor:grabbing!important}
`;

type Box = { top: number; left: number; width: number; height: number };

/** The box of an element; for display:contents wrappers (built-in parts), the union of its children. */
function rectOf(el: Element): Box | null {
  if (getComputedStyle(el).display !== "contents") {
    const r = el.getBoundingClientRect();
    return r.width || r.height ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
  }
  let top = Infinity,
    left = Infinity,
    bottom = -Infinity,
    right = -Infinity;
  for (const child of Array.from(el.children)) {
    const r = rectOf(child);
    if (!r) continue;
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    bottom = Math.max(bottom, r.top + r.height);
    right = Math.max(right, r.left + r.width);
  }
  return top === Infinity ? null : { top, left, width: right - left, height: bottom - top };
}

const horizontal = (holder: Element | null) => {
  if (!holder) return false;
  const s = getComputedStyle(holder);
  if (s.display.includes("grid")) return true;
  return s.display.includes("flex") && s.flexDirection.startsWith("row");
};

/** Child element boxes of a holder (the canvas root or a layout element's children box). */
function childNodes(holder: Element): HTMLElement[] {
  return Array.from(holder.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.hasAttribute("data-pb-id"));
}

export function CanvasRoot({ pageId, initial, menus: initialMenus, natives, initialStore, locale, productSlug, labels: renderLabels, nonce }: Props) {
  const [doc, setDoc] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [menus, setMenus] = useState<readonly Menu[]>(initialMenus);
  const [embedVersion, setEmbedVersion] = useState(0);
  const [labels, setLabels] = useState<CanvasLabels | null>(null);
  const [nonces, setNonces] = useState<Record<string, number>>({});
  const [store, setStore] = useState<Readonly<Record<string, ReactNode>>>(initialStore);
  const [hovered, setHovered] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ box: Box; line: boolean } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  useLayoutEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const editingRef = useRef<HTMLElement | null>(null);
  const wordingRef = useRef<{ from: string; shown: string } | null>(null);
  const requested = useRef(new Set<string>());
  const inFrame = useRef(false);

  const post = useCallback((msg: FromCanvas) => {
    if (inFrame.current) window.parent.postMessage(msg, window.location.origin);
  }, []);

  const elementOf = useCallback((id: string) => rootRef.current?.querySelector<HTMLElement>(`[data-pb-id="${id}"]`) ?? null, []);

  // Drop targets ---------------------------------------------------------------------------------
  const targetAt = useCallback(
    (x: number, y: number, movingId: string | null): { target: DropTarget; box: Box; line: boolean } | null => {
      const root = rootRef.current;
      const el = document.elementFromPoint(x, y);
      if (!root || !el || !root.contains(el)) return null;
      const nodes = docRef.current.nodes;
      if (movingId) {
        const m = elementOf(movingId);
        if (m && (m === el || m.contains(el))) return null;
      }
      const empty = el.closest("[data-pb-empty]");
      if (empty) {
        const r = rectOf(empty);
        return r ? { target: { parent: null, index: 0 }, box: r, line: false } : null;
      }
      const holderOf = (e: Element): { el: Element; id: string | null } => {
        const h = e.parentElement?.closest("[data-pb-children]");
        return h && root.contains(h) ? { el: h, id: h.getAttribute("data-pb-children") } : { el: root, id: null };
      };
      const valid = (parent: string | null) => !movingId || parent === null || !isInside(nodes, movingId, parent);
      const siblingTarget = (n: HTMLElement): { target: DropTarget; box: Box; line: boolean } | null => {
        const id = n.getAttribute("data-pb-id")!;
        const at = locate(nodes, id);
        const r = rectOf(n);
        if (!at || !r) return null;
        const holder = holderOf(n);
        if (!valid(holder.id)) return null;
        const rtl = getComputedStyle(holder.el === root ? document.body : holder.el).direction === "rtl";
        if (horizontal(holder.el === root ? null : holder.el)) {
          const after = rtl ? x < r.left + r.width / 2 : x > r.left + r.width / 2;
          const edge = after !== rtl ? r.left + r.width : r.left;
          return { target: { parent: holder.id, index: at.index + (after ? 1 : 0) }, box: { top: r.top, left: edge - 2, width: 4, height: r.height }, line: true };
        }
        const after = y > r.top + r.height / 2;
        return { target: { parent: holder.id, index: at.index + (after ? 1 : 0) }, box: { top: (after ? r.top + r.height : r.top) - 2, left: r.left, width: r.width, height: 4 }, line: true };
      };
      const insideTarget = (holder: Element, id: string): { target: DropTarget; box: Box; line: boolean } | null => {
        if (!valid(id)) return null;
        const kids = childNodes(holder).filter((k) => k.getAttribute("data-pb-id") !== movingId);
        if (!kids.length) {
          const r = rectOf(holder);
          return r ? { target: { parent: id, index: 0 }, box: r, line: false } : null;
        }
        const row = horizontal(holder);
        const rtl = getComputedStyle(holder).direction === "rtl";
        for (const k of kids) {
          const r = rectOf(k);
          if (!r) continue;
          const before = row ? (rtl ? x > r.left + r.width / 2 : x < r.left + r.width / 2) && y < r.top + r.height : y < r.top + r.height / 2;
          if (before) return siblingTarget(k) && { ...siblingTarget(k)!, target: { parent: id, index: locate(nodes, k.getAttribute("data-pb-id")!)!.index } };
        }
        return siblingTarget(kids[kids.length - 1]!) ?? null;
      };

      const node = el.closest<HTMLElement>("[data-pb-id]");
      if (!node || !root.contains(node)) return null;
      const id = node.getAttribute("data-pb-id")!;
      const n = findNode(nodes, id);
      if (n && elementDef(n.type)?.container) {
        const r = rectOf(node);
        const band = r ? Math.min(12, r.height / 4) : 0;
        // Near a layout element's top or bottom edge: before or after it; otherwise inside it.
        if (r && (y < r.top + band || y > r.top + r.height - band) && id !== movingId) return siblingTarget(node);
        const holder = node.hasAttribute("data-pb-children") ? node : node.querySelector(`[data-pb-children="${id}"]`);
        if (holder) return insideTarget(holder, id);
      }
      return siblingTarget(node);
    },
    [elementOf],
  );

  // Messages from the builder -------------------------------------------------------------------
  const dragAt = useCallback(
    (x: number, y: number, movingId: string | null) => {
      const t = targetAt(x, y, movingId);
      setDrop(t ? { box: t.box, line: t.line } : null);
      if (y < 48) window.scrollBy({ top: -24 });
      else if (y > window.innerHeight - 48) window.scrollBy({ top: 24 });
      return t?.target ?? null;
    },
    [targetAt],
  );

  useEffect(() => {
    if (window.parent === window) return;
    inFrame.current = true;
    const origin = window.location.origin;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== window.parent) return;
      const m = e.data as ToCanvas;
      if (!m || typeof m !== "object" || typeof m.type !== "string") return;
      if (m.type === "pb:state") {
        setDoc(m.doc);
        setSelected(m.selected);
        setMenus(m.menus);
        setEmbedVersion(m.embedVersion);
        setLabels(m.labels);
      } else if (m.type === "pb:drag") {
        post({ type: "pb:target", target: dragAt(m.x, m.y, m.moving) });
      } else if (m.type === "pb:dragend") {
        setDrop(null);
      } else if (m.type === "pb:reveal") {
        elementOf(m.id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        const el = elementOf(m.id);
        if (el && getComputedStyle(el).display === "contents") el.firstElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };
    window.addEventListener("message", onMessage);
    post({ type: "pb:ready", docId: pageId });
    return () => window.removeEventListener("message", onMessage);
  }, [dragAt, elementOf, pageId, post]);

  // Store elements: drawn on the server when their settings change -------------------------------
  useEffect(() => {
    const asked = requested.current;
    const missing: { key: string; node: Node }[] = [];
    for (const { node } of walk(doc.nodes)) {
      if (!elementDef(node.type)?.data) continue;
      const key = storeKey(node);
      if (key in store || asked.has(key)) continue;
      asked.add(key);
      missing.push({ key, node: { id: node.id, type: node.type, props: node.props } });
    }
    if (!missing.length) return;
    const timer = window.setTimeout(() => {
      void renderStoreElements({ locale, productSlug, items: missing.slice(0, 40) })
        .then((drawn) => setStore((s) => ({ ...s, ...drawn })))
        .catch(() => {
          for (const m of missing) asked.delete(m.key);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      for (const m of missing) asked.delete(m.key);
    };
  }, [doc, store, locale, productSlug]);

  // Editing text in place --------------------------------------------------------------------------
  const finishEditing = useCallback(
    (cancel: boolean) => {
      const el = editingRef.current;
      if (!el) return;
      editingRef.current = null;
      const wording = wordingRef.current;
      wordingRef.current = null;
      if (wording) {
        el.removeAttribute("contenteditable");
        const to = el.innerText.replace(/\s+/g, " ").trim();
        // Put the text back as it was; the editor's wording change then reaches the page like any other.
        el.textContent = el.getAttribute("data-look-from") ?? wording.shown;
        if (!cancel && to && to !== wording.shown.trim()) post({ type: "pb:wording", from: wording.from, to });
        return;
      }
      const id = el.closest("[data-pb-id]")?.getAttribute("data-pb-id");
      const field = el.getAttribute("data-pb-field");
      el.removeAttribute("contenteditable");
      if (!id || !field) return;
      if (!cancel) {
        const node = findNode(docRef.current.nodes, id);
        if (node?.type === "text") post({ type: "pb:rich", id, field, blocks: richFromDom(el) });
        else post({ type: "pb:text", id, field, value: el.innerText.replace(/\s+/g, " ").trim() });
      }
      // The text was changed outside React: draw the element afresh.
      setNonces((n) => ({ ...n, [id]: (n[id] ?? 0) + 1 }));
    },
    [post],
  );

  const startEditing = useCallback(
    (target: HTMLElement) => {
      finishEditing(false);
      const node = findNode(docRef.current.nodes, target.closest("[data-pb-id]")?.getAttribute("data-pb-id") ?? "");
      if (!node) return;
      target.setAttribute("contenteditable", node.type === "text" ? "true" : "plaintext-only");
      editingRef.current = target;
      target.focus();
      const onBlur = () => {
        target.removeEventListener("blur", onBlur);
        if (editingRef.current === target) finishEditing(false);
      };
      target.addEventListener("blur", onBlur);
    },
    [finishEditing],
  );

  // Pointer and keyboard ---------------------------------------------------------------------------
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const inOverlay = (t: EventTarget | null) => t instanceof Element && !!t.closest("[data-pb-overlay]");
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || inOverlay(t)) return;
      // Links and forms don't leave the page or send anything in the editor.
      if (t.closest("a[href]")) e.preventDefault();
      if (editingRef.current?.contains(t)) return;
      const node = t.closest("[data-pb-id]");
      if (node && root.contains(node)) {
        const id = node.getAttribute("data-pb-id")!;
        setSelected(id);
        post({ type: "pb:select", id });
      }
    };
    const onDblClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      const field = t?.closest<HTMLElement>("[data-pb-field]");
      if (field && root.contains(field)) {
        e.preventDefault();
        startEditing(field);
        return;
      }
      // Wording inside a built-in store part: a leaf element holding only text is edited in place too.
      const leaf = t instanceof HTMLElement ? t : null;
      if (!leaf || !leaf.closest('[data-pb-type="native"]') || !root.contains(leaf) || leaf.closest("input,textarea,select,svg")) return;
      if (!leaf.childNodes.length || [...leaf.childNodes].some((c) => c.nodeType !== Node.TEXT_NODE) || !leaf.textContent?.trim()) return;
      e.preventDefault();
      finishEditing(false);
      const shown = leaf.textContent;
      const from = (leaf.getAttribute("data-look-from") ?? shown).trim();
      leaf.setAttribute("contenteditable", "plaintext-only");
      editingRef.current = leaf;
      wordingRef.current = { from, shown };
      leaf.focus();
      const onBlur = () => {
        leaf.removeEventListener("blur", onBlur);
        if (editingRef.current === leaf) finishEditing(false);
      };
      leaf.addEventListener("blur", onBlur);
    };
    const onSubmit = (e: SubmitEvent) => e.preventDefault();
    const onMove = (e: MouseEvent) => {
      if (moving) return;
      const node = (e.target as Element | null)?.closest?.("[data-pb-id]");
      setHovered(node && root.contains(node) ? node.getAttribute("data-pb-id") : null);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (editingRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          finishEditing(true);
        } else if (e.key === "Enter" && editingRef.current.getAttribute("contenteditable") === "plaintext-only") {
          e.preventDefault();
          editingRef.current.blur();
        }
        return;
      }
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const known = ["Delete", "Backspace", "Escape"].includes(e.key) || (ctrl && /^[zycvdxs]$/i.test(e.key));
      if (!known) return;
      e.preventDefault();
      post({ type: "pb:key", key: e.key.toLowerCase(), ctrl, shift: e.shiftKey });
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!editingRef.current) return;
      e.preventDefault();
      const text = e.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", onDblClick, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("paste", onPaste, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("dblclick", onDblClick, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("paste", onPaste, true);
    };
  }, [finishEditing, moving, post, startEditing]);

  // Moving the selected element by its handle.
  const startMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!selected) return;
    e.preventDefault();
    const id = selected;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    document.documentElement.setAttribute("data-pb-moving", "");
    setMoving(id);
    let target: DropTarget | null = null;
    const onMove = (ev: PointerEvent) => {
      target = dragAt(ev.clientX, ev.clientY, id);
    };
    const end = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", cancel);
      document.documentElement.removeAttribute("data-pb-moving");
      setMoving(null);
      setDrop(null);
      if (target) post({ type: "pb:move", id, target });
    };
    const cancel = () => {
      target = null;
      end();
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", cancel);
  };

  // Rendering -----------------------------------------------------------------------------------------
  const lastCss = useRef("");
  const css = useMemo(() => {
    // A setting that is still being typed must not break the page: keep the last CSS that could be built.
    try {
      lastCss.current = documentCss(doc, "editor");
    } catch {
      /* keep lastCss */
    }
    return `${EDITOR_CSS}\n${lastCss.current}`;
  }, [doc]);
  const ctx: RenderCtx = {
    locale,
    pageId,
    natives,
    menus,
    store: (node) => store[storeKey(node)] ?? <div className="grid min-h-24 place-items-center rounded-md bg-black/5 text-sm opacity-60">{labels?.loading ?? ""}</div>,
    editor: { embedVersion, nativeLabel: (k) => labels?.natives[k] ?? k, emptyLabel: labels?.empty ?? "", nonces, Guard: NodeGuard },
    labels: renderLabels,
  };

  return (
    <>
      <style nonce={nonce} suppressHydrationWarning data-pb-canvas-css="" dangerouslySetInnerHTML={{ __html: css }} />
      <div ref={rootRef} className="contents" data-pb-canvas={pageId}>
        {doc.nodes.length ? (
          <BuilderNodes nodes={doc.nodes} ctx={ctx} />
        ) : (
          <div data-pb-empty="" className="mx-auto my-6 grid min-h-40 w-[calc(100%-2rem)] max-w-5xl place-items-center rounded-xl border-2 border-dashed border-black/20 p-6 text-center text-sm opacity-70">
            {labels?.drop ?? ""}
          </div>
        )}
      </div>
      <Overlay
        root={rootRef}
        doc={doc}
        selected={selected}
        hovered={moving ? null : hovered}
        drop={drop}
        moving={moving}
        labels={labels}
        onCommand={(command) => selected && post({ type: "pb:command", command, id: selected })}
        onMoveStart={startMove}
      />
    </>
  );
}

function Overlay({
  root,
  doc,
  selected,
  hovered,
  drop,
  moving,
  labels,
  onCommand,
  onMoveStart,
}: {
  root: React.RefObject<HTMLDivElement | null>;
  doc: BuilderDocument;
  selected: string | null;
  hovered: string | null;
  drop: { box: Box; line: boolean } | null;
  moving: string | null;
  labels: CanvasLabels | null;
  onCommand: (c: "duplicate" | "remove" | "parent") => void;
  onMoveStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  const [boxes, setBoxes] = useState<{ sel: Box | null; hov: Box | null }>({ sel: null, hov: null });
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const find = (id: string | null) => {
        const el = id ? root.current?.querySelector(`[data-pb-id="${id}"]`) : null;
        return el ? rectOf(el) : null;
      };
      const sel = find(selected);
      const hov = hovered && hovered !== selected ? find(hovered) : null;
      setBoxes((b) => (JSON.stringify(b) === JSON.stringify({ sel, hov }) ? b : { sel, hov }));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [root, selected, hovered, doc]);

  const label = (id: string | null) => {
    const n = id ? findNode(doc.nodes, id) : null;
    if (!n || !labels) return "";
    if (n.label) return n.label;
    return n.type === "native" ? (labels.natives[String(n.props.key)] ?? "") : (labels.types[n.type] ?? n.type);
  };
  const selNode = selected ? findNode(doc.nodes, selected) : null;
  const place = (b: Box) => ({ top: b.top, left: b.left, width: b.width, height: b.height });
  const btn = "inline-flex size-7 items-center justify-center rounded hover:bg-white/20";
  const icon = (d: string) => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );

  return (
    <div data-pb-overlay="" data-look-overlay="" style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 2147483640 }}>
      {boxes.hov ? <div style={{ position: "fixed", ...place(boxes.hov), outline: "1px dashed #17191c", outlineOffset: 1, borderRadius: 3 }} /> : null}
      {boxes.sel ? (
        <div style={{ position: "fixed", ...place(boxes.sel), outline: `2px solid ${BRAND}`, outlineOffset: 1, borderRadius: 3 }}>
          <div
            dir="auto"
            style={{
              position: "absolute",
              insetBlockEnd: "100%",
              insetInlineStart: -2,
              marginBlockEnd: 3,
              pointerEvents: moving ? "none" : "auto",
              opacity: moving ? 0.4 : 1,
              ...(boxes.sel.top < 36 ? { insetBlockEnd: "auto", insetBlockStart: 3 } : {}),
            }}
            className="flex items-center gap-0.5 whitespace-nowrap rounded-md px-1 py-0.5 text-xs font-semibold text-white shadow-lg"
            data-pb-toolbar=""
          >
            <span style={{ background: BRAND }} className="absolute inset-0 -z-10 rounded-md" />
            <span className="px-1.5">{label(selected)}</span>
            {selNode ? (
              <>
                <button type="button" className={btn} title={labels?.parent} aria-label={labels?.parent} onClick={() => onCommand("parent")}>
                  {icon("M12 19V5M5 12l7-7 7 7")}
                </button>
                <button type="button" className={`${btn} cursor-grab touch-none`} title={labels?.move} aria-label={labels?.move} onPointerDown={onMoveStart}>
                  {icon("M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20")}
                </button>
                {selNode.type !== "native" ? (
                  <button type="button" className={btn} title={labels?.duplicate} aria-label={labels?.duplicate} onClick={() => onCommand("duplicate")}>
                    {icon("M8 8h12v12H8zM4 16V4h12")}
                  </button>
                ) : null}
                <button type="button" className={btn} title={labels?.remove} aria-label={labels?.remove} onClick={() => onCommand("remove")}>
                  {icon("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3")}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {drop ? <div style={{ position: "fixed", ...place(drop.box), background: drop.line ? BRAND : "rgb(198 90 25 / 0.12)", outline: drop.line ? "none" : `2px dashed ${BRAND}`, borderRadius: 3 }} /> : null}
    </div>
  );
}

/** One element that fails to draw shows an empty box (and recovers on its next change) instead of breaking the canvas. */
class NodeGuard extends Component<{ id: string; children: ReactNode }, { failed: unknown }> {
  override state = { failed: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { failed: error ?? true };
  }
  override componentDidUpdate(prev: { children: ReactNode }) {
    if (this.state.failed && prev.children !== this.props.children) this.setState({ failed: null });
  }
  override render() {
    if (this.state.failed) return <div data-pb-id={this.props.id} className="min-h-10 rounded-md border border-dashed border-red-400/60" />;
    return this.props.children;
  }
}
