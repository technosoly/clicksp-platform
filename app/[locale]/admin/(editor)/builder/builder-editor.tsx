"use client";

import { useLocale, useTranslations } from "next-intl";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DropTarget, FromCanvas, ToCanvas } from "@/components/builder/canvas/protocol";
import { PB_EDIT_PARAM } from "@/components/builder/canvas/protocol";
import type { ToPreview } from "@/components/look/preview-protocol";
import { LOOK_PREVIEW_PARAM } from "@/components/look/preview-protocol";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { publishAction, restoreAction, saveDraftAction } from "@/modules/appearance/api/appearance-actions";
import { checkCss, checkText, cleanDocument, dropRetired, documentCss as lookCss, pagesShownWith, type LookDocument } from "@/modules/appearance/domain/document";
import type { PageKey as LookPageKey } from "@/modules/appearance/domain/registry";
import type { EditorData } from "@/modules/appearance/service/appearance";
import { publishBuilderPageAction, restoreBuilderRevisionAction, saveBuilderDraftAction, uploadBuilderMediaAction, type BuilderActionResult } from "@/modules/pagebuilder/api/builder-actions";
import { codeOf, validateDocument, type BuilderDocument, type DocProblem, type Node } from "@/modules/pagebuilder/domain/document";
import { elementDef, ELEMENTS } from "@/modules/pagebuilder/domain/elements";
import { defaultDocument, isSystemPageKey, nativeNode } from "@/modules/pagebuilder/domain/pages";
import type { RichText } from "@/modules/pagebuilder/domain/rich-text";
import { DEVICES, type Device } from "@/modules/pagebuilder/domain/style";
import { cloneWithNewIds, duplicateNode, findNode, insertNode, locate, moveNode, removeNode, updateNode } from "@/modules/pagebuilder/domain/tree";
import { CanvasFrame, type CanvasHandle } from "./canvas-frame";
import type { FieldEnv } from "./fields";
import { GlobalPanel } from "./global-panel";
import { HistoryDialog, type Revision } from "./history-dialog";
import { NodeInspector, PageInspector, type InspectorTab } from "./inspector";
import { Layers } from "./layers";
import { ConfirmDialog } from "./legacy/confirm-dialog";
import { PagesPanel, type PageItem } from "./pages-panel";
import { Palette } from "./palette";
import { Icon, PATHS } from "./ui";

/**
 * The page builder (Website > Page builder), Super Admin only. Left: elements,
 * layers, pages and site-wide settings. Centre: the real page in a frame,
 * drawn from the draft as it changes. Right: settings of the selected element
 * (content, style per screen size, advanced) or of the page. Drafts save by
 * themselves; visitors see nothing until "Publish". Every save and publish is
 * authorized again on the server.
 */

export type OpenedPage = {
  id: string;
  systemKey: string | null;
  slug: string | null;
  titleFa: string;
  titleEn: string;
  isPublished: boolean;
  version: number;
  natives: readonly string[];
  draft: BuilderDocument;
  published: BuilderDocument | null;
  history: Revision[];
};

export type LookData = { draft: LookDocument; version: number; published: LookDocument; history: Revision[]; texts: EditorData["texts"] };

type LeftTab = "elements" | "layers" | "pages" | "global";
type SaveState = "saved" | "unsaved" | "saving" | "error" | "mfa" | "conflict" | "invalid";
type Snapshot = { doc: BuilderDocument; look: LookDocument };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const CLIPBOARD = "clicksp-pb-clipboard";

/** What may be saved of the look: wording and CSS that would be refused are left out (the field says why). */
function lookForSave(doc: LookDocument, saved: LookDocument, texts: Map<string, { fa: string; en: string }>): LookDocument {
  const text: LookDocument["text"] = {};
  for (const [key, v] of Object.entries(doc.text)) {
    const base = texts.get(key);
    if (!base) continue;
    const kept: { fa?: string; en?: string } = {};
    for (const l of ["fa", "en"] as const) if (v[l] && checkText(v[l]!, base[l]) === null) kept[l] = v[l];
    text[key] = kept;
  }
  const pages: LookDocument["pages"] = {};
  for (const [key, look] of Object.entries(doc.pages) as [LookPageKey, NonNullable<LookDocument["pages"][LookPageKey]>][]) {
    const css = look.css && checkCss(look.css) !== null ? saved.pages[key]?.css : look.css;
    pages[key] = { ...look, css };
  }
  return cleanDocument(dropRetired({ ...doc, pages, text }));
}

export function BuilderEditor({
  pages,
  page,
  look: lookData,
  previewPath,
  lookKeys,
  lookContent,
  globalContent,
  renderedAt,
}: {
  pages: PageItem[];
  page: OpenedPage;
  look: LookData;
  previewPath: string | null;
  lookKeys: readonly LookPageKey[];
  lookContent: Partial<Record<LookPageKey, ReactNode[]>>;
  globalContent: ReactNode[];
  renderedAt: number;
}) {
  const t = useTranslations("BuilderEditor");
  const locale = useLocale() === "en" ? "en" : "fa";
  const router = useRouter();
  const region = page.systemKey === "header" || page.systemKey === "footer";

  // Documents and undo history ----------------------------------------------------------------------
  const [doc, setDocState] = useState<BuilderDocument>(page.draft);
  const [look, setLookState] = useState<LookDocument>(lookData.draft);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const lastPush = useRef(0);
  const [, bump] = useState(0);
  const current = useRef<Snapshot>({ doc, look });
  current.current = { doc, look };

  const push = useCallback(() => {
    const now = Date.now();
    // Typing in one field makes one undo step, not one per key.
    if (now - lastPush.current > 600) {
      past.current = [...past.current.slice(-99), current.current];
      future.current = [];
    }
    lastPush.current = now;
    bump((n) => n + 1);
  }, []);
  const setDoc = useCallback(
    (fn: (d: BuilderDocument) => BuilderDocument) => {
      const next = fn(current.current.doc);
      if (next === current.current.doc || same(next, current.current.doc)) return;
      push();
      current.current = { ...current.current, doc: next };
      setDocState(next);
    },
    [push],
  );
  const setLook = useCallback(
    (fn: (d: LookDocument) => LookDocument) => {
      const next = fn(current.current.look);
      if (same(next, current.current.look)) return;
      push();
      current.current = { ...current.current, look: next };
      setLookState(next);
    },
    [push],
  );
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    lastPush.current = 0;
    current.current = prev;
    setDocState(prev.doc);
    setLookState(prev.look);
    bump((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    lastPush.current = 0;
    current.current = next;
    setDocState(next.doc);
    setLookState(next.look);
    bump((n) => n + 1);
  }, []);

  // View state ------------------------------------------------------------------------------------------
  const [selected, setSelected] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const [previewLocale, setPreviewLocale] = useState<"fa" | "en">(locale);
  const [leftTab, setLeftTab] = useState<LeftTab>("elements");
  const [rightTab, setRightTab] = useState<InspectorTab>("content");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [codeUnlocked, setCodeUnlocked] = useState(false);
  const [dialog, setDialog] = useState<null | "publish" | "history" | "unlock" | "removeNative">(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string; mfa?: boolean; nodeId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [embedVersion, setEmbedVersion] = useState(0);
  const [ghost, setGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const dropTarget = useRef<DropTarget | null>(null);

  useEffect(() => {
    if (selected && !findNode(doc.nodes, selected)) setSelected(null);
  }, [doc, selected]);

  // Server-rendered forms (site name, footer...) saved: the server drew the page again.
  // A refresh this editor asked for itself (after publishing) changes nothing the canvas shows: no reload then.
  const firstRender = useRef(renderedAt);
  const quietRefresh = useRef(false);
  useEffect(() => {
    if (renderedAt !== firstRender.current) {
      firstRender.current = renderedAt;
      if (quietRefresh.current) quietRefresh.current = false;
      else setReloadKey((k) => k + 1);
    }
  }, [renderedAt]);

  // Labels ------------------------------------------------------------------------------------------------
  const typeLabel = useCallback((type: string) => (t.has(`elements.${type}`) ? t(`elements.${type}`) : type), [t]);
  const nativeLabel = useCallback((key: string) => (t.has(`natives.${key.replace(".", "_")}`) ? t(`natives.${key.replace(".", "_")}`) : key), [t]);
  const nodeLabel = useCallback((n: Node) => n.label || (n.type === "native" ? nativeLabel(String(n.props.key)) : typeLabel(n.type)), [nativeLabel, typeLabel]);
  const pageTitle = locale === "en" ? page.titleEn || page.titleFa : page.titleFa;

  // Saving ------------------------------------------------------------------------------------------------
  const textMap = useMemo(() => {
    const m = new Map<string, { fa: string; en: string }>();
    for (const list of Object.values(lookData.texts)) for (const e of list) m.set(e.key, { fa: e.fa, en: e.en });
    return m;
  }, [lookData.texts]);
  const pageVersion = useRef(page.version);
  const lookVersion = useRef(lookData.version);
  const savedDoc = useRef(JSON.stringify(page.draft));
  const savedCode = useRef(codeOf(page.draft));
  const savedLookRaw = useRef<LookDocument>(lookData.draft);
  const savedLook = useRef(JSON.stringify(lookForSave(lookData.draft, lookData.draft, textMap)));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const inFlight = useRef<Promise<boolean> | null>(null);
  const [published, setPublished] = useState({ doc: page.published, look: lookData.published });

  const problemText = useCallback(
    (p: DocProblem) => {
      const m = /^node:([a-z0-9]+)(?:\.(\w+))?/.exec(p.path);
      const node = m ? findNode(current.current.doc.nodes, m[1]!) : null;
      const field = m?.[2] ? (t.has(`fields.${m[2]}`) ? t(`fields.${m[2]}`) : m[2]) : "";
      const key = t.has(`problems.${p.problem}`) ? `problems.${p.problem}` : "problems.invalid";
      return { text: t(key, { element: node ? nodeLabel(node) : t("pageSettings.title"), field }), nodeId: node?.id };
    },
    [nodeLabel, t],
  );

  const report = useCallback(
    (r: BuilderActionResult | { ok: boolean; error?: string; problem?: unknown }): boolean => {
      if (r.ok) return true;
      const error = (r as { error: string }).error;
      if (error === "mfa_required") {
        setSaveState("mfa");
        setNotice({ tone: "error", text: t("errors.mfa_required"), mfa: true });
      } else if (error === "conflict") {
        setSaveState("conflict");
        setNotice({ tone: "error", text: t("errors.conflict") });
      } else if (error === "invalid" && r.problem && typeof r.problem === "object" && "path" in (r.problem as object)) {
        setSaveState("invalid");
        setNotice({ tone: "error", ...problemText(r.problem as DocProblem) });
      } else {
        setNotice({ tone: "error", text: t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unexpected") });
      }
      return false;
    },
    [problemText, t],
  );

  const pendingWork = useCallback(() => {
    const { doc: d, look: l } = current.current;
    return { doc: JSON.stringify(d) !== savedDoc.current, look: JSON.stringify(lookForSave(l, savedLookRaw.current, textMap)) !== savedLook.current };
  }, [textMap]);

  const save = useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    const run = (async () => {
      const { doc: d, look: l } = current.current;
      const work = pendingWork();
      if (!work.doc && !work.look) {
        setSaveState("saved");
        return true;
      }
      if (work.doc) {
        const checked = validateDocument(d, page.natives);
        if ("error" in checked) {
          setSaveState("invalid");
          setNotice({ tone: "error", ...problemText(checked.error) });
          return false;
        }
      }
      setSaveState("saving");
      try {
        if (work.doc) {
          const r = await saveBuilderDraftAction(locale, page.id, d, pageVersion.current);
          if (!r.ok || r.version === undefined) return report(r) && false;
          pageVersion.current = r.version;
          savedDoc.current = JSON.stringify(d);
          const code = codeOf(d);
          if (code !== savedCode.current) {
            savedCode.current = code;
            setEmbedVersion((v) => v + 1);
          }
        }
        if (work.look) {
          const body = lookForSave(l, savedLookRaw.current, textMap);
          const r = await saveDraftAction(locale, body, lookVersion.current);
          if (!r.ok || r.version === undefined) return report(r) && false;
          lookVersion.current = r.version;
          savedLookRaw.current = l;
          savedLook.current = JSON.stringify(body);
          if (same(body.global?.code ?? "", lookData.draft.global?.code ?? "") === false) setEmbedVersion((v) => v + 1);
        }
        const still = pendingWork();
        setSaveState(still.doc || still.look ? "unsaved" : "saved");
        setNotice((n) => (n?.tone === "error" ? null : n));
        return true;
      } catch {
        setSaveState("error");
        setNotice({ tone: "error", text: t("errors.offline") });
        return false;
      }
    })();
    inFlight.current = run;
    try {
      return await run;
    } finally {
      inFlight.current = null;
    }
  }, [locale, lookData.draft.global?.code, page.id, page.natives, pendingWork, problemText, report, t, textMap]);

  // Autosave a moment after the last change.
  useEffect(() => {
    if (saveState === "conflict") return;
    const work = pendingWork();
    if (!work.doc && !work.look) return;
    if (saveState === "saved") setSaveState("unsaved");
    const timer = window.setTimeout(() => void save(), 1000);
    return () => window.clearTimeout(timer);
  }, [doc, look, save, saveState, pendingWork]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const w = pendingWork();
      if (w.doc || w.look || saveState === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingWork, saveState]);

  // Editing -----------------------------------------------------------------------------------------------
  const notify = useCallback((text: string) => setNotice({ tone: "error", text }), []);
  const select = useCallback((id: string | null, reveal = false) => {
    setSelected(id);
    if (id && reveal) canvas.current?.reveal(id);
  }, []);
  const insertAt = useCallback(
    (node: Node, target: DropTarget | null) => {
      setDoc((d) => {
        let parent: string | null = null;
        let index = d.nodes.length;
        if (target) ({ parent, index } = target);
        else if (selected) {
          const sel = findNode(d.nodes, selected);
          if (sel && elementDef(sel.type)?.container) {
            parent = sel.id;
            index = sel.children?.length ?? 0;
          } else {
            const at = locate(d.nodes, selected);
            if (at) ({ parent, index } = { parent: at.parent, index: at.index + 1 });
          }
        }
        return insertNode(d, parent, index, node);
      });
      select(node.id, true);
      setRightTab("content");
    },
    [select, selected, setDoc],
  );

  const removeSelected = useCallback(
    (force = false) => {
      if (!selected) return;
      const n = findNode(current.current.doc.nodes, selected);
      if (!n) return;
      if (n.type === "native" && !force) return setDialog("removeNative");
      const at = locate(current.current.doc.nodes, selected);
      setDoc((d) => removeNode(d, selected));
      setSelected(at?.parent ?? null);
    },
    [selected, setDoc],
  );
  const duplicateSelected = useCallback(() => {
    if (!selected) return;
    const r = duplicateNode(current.current.doc, selected);
    if (!r.id) return;
    setDoc(() => r.doc);
    select(r.id);
  }, [select, selected, setDoc]);
  const copySelected = useCallback(() => {
    const n = selected ? findNode(current.current.doc.nodes, selected) : null;
    if (!n || n.type === "native") return;
    try {
      localStorage.setItem(CLIPBOARD, JSON.stringify(n));
      setNotice({ tone: "ok", text: t("copied") });
    } catch {
      /* storage full or blocked: nothing to copy to */
    }
  }, [selected, t]);
  const paste = useCallback(() => {
    let node: Node | null = null;
    try {
      node = JSON.parse(localStorage.getItem(CLIPBOARD) ?? "null") as Node | null;
    } catch {
      node = null;
    }
    const copy = node && typeof node === "object" && elementDef(node.type) ? cloneWithNewIds(node) : null;
    if (!copy) return;
    const at = selected ? locate(current.current.doc.nodes, selected) : null;
    insertAt(copy, at ? { parent: at.parent, index: at.index + 1 } : null);
  }, [insertAt, selected]);
  const selectParent = useCallback(() => {
    const at = selected ? locate(current.current.doc.nodes, selected) : null;
    if (at?.parent) select(at.parent, true);
  }, [select, selected]);
  const hasClipboard = () => {
    try {
      return !!localStorage.getItem(CLIPBOARD);
    } catch {
      return false;
    }
  };

  const onKey = useCallback(
    (key: string, ctrl: boolean, shift: boolean) => {
      if (ctrl && key === "z") return shift ? redo() : undo();
      if (ctrl && key === "y") return redo();
      if (ctrl && key === "s") return void save();
      if (ctrl && key === "c") return copySelected();
      if (ctrl && key === "x") {
        copySelected();
        return removeSelected();
      }
      if (ctrl && key === "v") return paste();
      if (ctrl && key === "d") return duplicateSelected();
      if (key === "delete" || key === "backspace") return removeSelected();
      if (key === "escape") return select(null);
    },
    [copySelected, duplicateSelected, paste, redo, removeSelected, save, select, undo],
  );
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s")) return;
      if (document.querySelector("dialog[open]")) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (!(["delete", "backspace", "escape"].includes(key) || (ctrl && /^[zycvdxs]$/.test(key)))) return;
      e.preventDefault();
      onKey(key, ctrl, e.shiftKey);
    };
    window.addEventListener("keydown", onDown);
    return () => window.removeEventListener("keydown", onDown);
  }, [onKey]);

  // The canvas ----------------------------------------------------------------------------------------------
  const onCanvas = useCallback(
    (m: FromCanvas) => {
      switch (m.type) {
        case "pb:select":
          setSelected(m.id);
          if (m.id) setRightOpen(true);
          break;
        case "pb:target":
          dropTarget.current = m.target;
          break;
        case "pb:move":
          setDoc((d) => moveNode(d, m.id, m.target.parent, m.target.index));
          break;
        case "pb:text":
          if (!inlineField(current.current.doc, m.id, m.field, ["text", "textarea"])) break;
          setDoc((d) =>
            updateNode(d, m.id, (n) => {
              const v = { ...((n.props[m.field] as Record<string, string> | undefined) ?? {}) };
              if (m.value) v[previewLocale] = m.value.slice(0, 500);
              else delete v[previewLocale];
              return { ...n, props: { ...n.props, [m.field]: v } };
            }),
          );
          break;
        case "pb:rich":
          if (!inlineField(current.current.doc, m.id, m.field, ["rich"])) break;
          setDoc((d) => updateNode(d, m.id, (n) => ({ ...n, props: { ...n.props, [m.field]: { ...((n.props[m.field] as Record<string, RichText> | undefined) ?? {}), [previewLocale]: m.blocks } } })));
          break;
        case "pb:command":
          setSelected(m.id);
          if (m.command === "duplicate") {
            const r = duplicateNode(current.current.doc, m.id);
            if (r.id) {
              setDoc(() => r.doc);
              setSelected(r.id);
            }
          } else if (m.command === "remove") {
            const n = findNode(current.current.doc.nodes, m.id);
            if (n?.type === "native") setDialog("removeNative");
            else setDoc((d) => removeNode(d, m.id));
          } else {
            const at = locate(current.current.doc.nodes, m.id);
            if (at?.parent) setSelected(at.parent);
          }
          break;
        case "pb:key":
          onKey(m.key, m.ctrl, m.shift);
          break;
        case "pb:wording": {
          // The wording of a store part edited in the canvas: find which text it is, as the page drew it.
          const loc = previewLocale;
          const norm = (v: string) => v.replace(/\s+/g, " ").trim();
          const keys = [...new Set([...lookKeys, "site"].flatMap((k) => (lookData.texts[k as LookPageKey] ?? []).map((e) => e.key)))];
          const key = keys.find((k) => {
            const base = textMap.get(k);
            return base && norm(published.look.text[k]?.[loc] || base[loc]) === norm(m.from);
          });
          const base = key ? textMap.get(key) : undefined;
          if (!key || !base) {
            setNotice({ tone: "error", text: t("wording.unknown") });
            break;
          }
          if (checkText(m.to.slice(0, 500), base[loc]) !== null) {
            setNotice({ tone: "error", text: t("wording.invalid") });
            break;
          }
          setLook((l) => ({ ...l, text: { ...l.text, [key]: { ...l.text[key], [loc]: m.to.slice(0, 500) } } }));
          break;
        }
      }
    },
    [onKey, previewLocale, setDoc, lookKeys, lookData.texts, textMap, published.look.text, setLook, t],
  );

  const startPaletteDrag = useCallback(
    (make: () => Node, label: string, e: React.PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      el.setPointerCapture(e.pointerId);
      const start = { x: e.clientX, y: e.clientY };
      let dragging = false;
      let over = false;
      dropTarget.current = null;
      const move = (ev: PointerEvent) => {
        if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
        dragging = true;
        setGhost({ label, x: ev.clientX, y: ev.clientY });
        over = canvas.current?.dragAt(ev.clientX, ev.clientY) ?? false;
        if (!over) dropTarget.current = null;
      };
      const end = (ev: PointerEvent) => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", end);
        el.removeEventListener("pointercancel", cancel);
        setGhost(null);
        canvas.current?.dragEnd();
        if (!dragging) insertAt(make(), null);
        else if (over && dropTarget.current && ev.type === "pointerup") insertAt(make(), dropTarget.current);
        dropTarget.current = null;
      };
      const cancel = (ev: PointerEvent) => {
        dragging = true;
        over = false;
        end(ev);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", cancel);
    },
    [insertAt],
  );

  const missingNatives = page.natives.filter((k) => !doc.nodes.some(function has(n: Node): boolean {
    return (n.type === "native" && n.props.key === k) || (n.children ?? []).some(has);
  }));

  const canvasState = useMemo<ToCanvas>(
    () => ({
      type: "pb:state",
      doc,
      selected,
      device,
      embedVersion,
      menus: look.global?.menus ?? [],
      labels: {
        types: Object.fromEntries(ELEMENTS.map((e) => [e.type, typeLabel(e.type)])),
        natives: Object.fromEntries(page.natives.map((k) => [k, nativeLabel(k)])),
        empty: t("canvas.empty"),
        parent: t("commands.parent"),
        duplicate: t("commands.duplicate"),
        remove: t("commands.remove"),
        move: t("commands.move"),
        drop: t("canvas.drop"),
        loading: t("canvas.loadingElement"),
      },
    }),
    [doc, selected, device, embedVersion, look.global?.menus, page.natives, typeLabel, nativeLabel, t],
  );

  const shownLook = useMemo<LookPageKey[]>(() => (region ? pagesShownWith("home") : page.systemKey && lookKeys[0] ? pagesShownWith(lookKeys[0]) : pagesShownWith("site")), [region, page.systemKey, lookKeys]);
  const lookMessage = useMemo<ToPreview>(() => {
    const body = lookForSave(look, savedLookRaw.current, textMap);
    const texts: ToPreview["texts"] = [];
    const keys = new Set([...Object.keys(look.text), ...Object.keys(published.look.text)]);
    for (const key of keys) {
      const base = textMap.get(key);
      if (!base) continue;
      const pub = published.look.text[key]?.[previewLocale] || base[previewLocale];
      const draft = look.text[key]?.[previewLocale];
      const to = draft && checkText(draft, base[previewLocale]) === null ? draft : base[previewLocale];
      if (pub !== to) texts.push({ from: pub, to });
    }
    return { type: "clicksp-look:update", css: lookCss(body, shownLook), texts, elements: [], selected: null, pick: false };
  }, [look, published.look.text, previewLocale, shownLook, textMap]);

  const src = previewPath ? `/${previewLocale}${previewPath}${previewPath.includes("?") ? "&" : "?"}${LOOK_PREVIEW_PARAM}=1&${PB_EDIT_PARAM}=${page.id}&r=${reloadKey}` : null;

  // Publishing ------------------------------------------------------------------------------------------------
  const pageChanged = useMemo(() => {
    const base = published.doc ?? (page.systemKey && isSystemPageKey(page.systemKey) ? defaultDocument(page.systemKey) : null);
    return !base || !same(base, doc) || (!published.doc && !page.systemKey);
  }, [doc, page.systemKey, published.doc]);
  const lookChanged = useMemo(() => !same(cleanDocument(published.look), lookForSave(look, savedLookRaw.current, textMap)), [look, published.look, textMap]);

  const publish = async () => {
    setDialog(null);
    setBusy(true);
    try {
      if (!(await save())) return;
      let pageNo: number | undefined;
      if (pageChanged) {
        const r = await publishBuilderPageAction(locale, page.id, pageVersion.current);
        if (!report(r)) return;
        pageNo = r.ok ? r.revisionNo : undefined;
        setPublished((p) => ({ ...p, doc: current.current.doc }));
      }
      if (lookChanged) {
        const r = await publishAction(locale, lookVersion.current);
        if (!r.ok && r.error !== "nothing" && !report(r)) return;
        setPublished((p) => ({ ...p, look: savedLookRaw.current }));
      }
      setNotice({ tone: "ok", text: pageNo ? t("publishedNo", { number: pageNo }) : t("publishedDone") });
      quietRefresh.current = true;
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const restorePage = async (n: number) => {
    setBusy(true);
    try {
      if (!(await save())) return;
      const r = await restoreBuilderRevisionAction(locale, page.id, n, pageVersion.current);
      if (report(r)) window.location.reload();
    } finally {
      setBusy(false);
    }
  };
  const restoreSite = async (n: number) => {
    setBusy(true);
    try {
      if (!(await save())) return;
      const r = await restoreAction(locale, n, lookVersion.current);
      if (report(r)) window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  const openPage = async (id: string) => {
    if (id === page.id) return;
    if (!(await save())) return;
    router.push(`/admin/builder?page=${id}`);
  };
  const openRegion = (r: "header" | "footer") => {
    const target = pages.find((p) => p.systemKey === r);
    if (target) void openPage(target.id);
  };

  const env: FieldEnv = { locale, menus: look.global?.menus ?? [], codeUnlocked, askUnlockCode: () => setDialog("unlock"), notify };
  const upload = useCallback(
    async (file: File): Promise<string | null> => {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", "image");
      try {
        const r = await uploadBuilderMediaAction(locale, form);
        if (r.ok) return r.src;
        notify(t.has(`uploadErrors.${r.error}`) ? t(`uploadErrors.${r.error}`) : t("uploadErrors.unexpected"));
      } catch {
        notify(t("uploadErrors.unexpected"));
      }
      return null;
    },
    [locale, notify, t],
  );

  const selectedNode = selected ? findNode(doc.nodes, selected) : null;
  const statusText = t(`status.${saveState}`);
  const ownLookCss = !region && page.systemKey && lookKeys[0] ? lookKeys[0] : null;

  return (
    <div className="grid h-dvh grid-rows-[auto_1fr] bg-muted text-foreground" data-testid="pb-editor">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-black/20 bg-secondary px-2 py-1.5 text-secondary-foreground">
        <Link href="/admin" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-brand-offwhite/80 hover:bg-white/10 hover:text-brand-offwhite">
          <Icon d={PATHS.back} className="size-4 ltr:rotate-180" />
          {t("back")}
        </Link>
        <button type="button" onClick={() => setLeftOpen((o) => !o)} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10" title={t("toggleLeft")} aria-label={t("toggleLeft")} aria-pressed={leftOpen}>
          <Icon d={PATHS.panelStart} />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold" data-testid="pb-heading">
            {pageTitle}
          </h1>
          <p className="text-[11px] text-brand-offwhite/60">{t("title")}</p>
        </div>
        <div role="radiogroup" aria-label={t("deviceLabel")} className="ms-2 flex items-center gap-0.5 rounded-lg bg-white/10 p-0.5">
          {DEVICES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={device === d}
              onClick={() => setDevice(d)}
              title={t(`devices.${d}`)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors", device === d ? "bg-brand-offwhite text-brand-charcoal" : "text-brand-offwhite/80 hover:bg-white/10")}
              data-testid={`pb-device-${d}`}
            >
              <Icon d={PATHS[d]} />
              <span className="hidden xl:inline">{t(`devices.${d}`)}</span>
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label={t("previewLanguage")} className="flex items-center gap-0.5 rounded-lg bg-white/10 p-0.5">
          {(["fa", "en"] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={previewLocale === l} onClick={() => setPreviewLocale(l)} className={cn("h-8 rounded-md px-2.5 text-xs font-medium", previewLocale === l ? "bg-brand-offwhite text-brand-charcoal" : "text-brand-offwhite/80 hover:bg-white/10")}>
              {t(`locales.${l}`)}
            </button>
          ))}
        </div>
        <div className="flex items-center">
          <button type="button" onClick={undo} disabled={!past.current.length} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10 disabled:opacity-40" title={t("undo")} aria-label={t("undo")} data-testid="pb-undo">
            <Icon d={PATHS.undo} />
          </button>
          <button type="button" onClick={redo} disabled={!future.current.length} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10 disabled:opacity-40" title={t("redo")} aria-label={t("redo")} data-testid="pb-redo">
            <Icon d={PATHS.redo} />
          </button>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <span role="status" className={cn("text-xs", saveState === "saved" ? "text-brand-offwhite/70" : saveState === "saving" || saveState === "unsaved" ? "text-brand-silver" : "text-[#ffb08a]")} data-testid="pb-save-state">
            {statusText}
          </span>
          {saveState === "error" || saveState === "invalid" ? (
            <button type="button" onClick={() => void save()} className="h-8 rounded-md px-2 text-xs text-brand-offwhite underline">
              {t("retry")}
            </button>
          ) : null}
          <button type="button" onClick={() => setDialog("history")} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-brand-offwhite/90 hover:bg-white/10" data-testid="pb-history-open">
            <Icon d={PATHS.history} />
            <span className="hidden lg:inline">{t("history.open")}</span>
          </button>
          {page.isPublished && (page.slug || (page.systemKey && !region)) && previewPath ? (
            <a href={`/${previewLocale}${page.slug ? `/${page.slug}` : previewPath}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-brand-offwhite/90 hover:bg-white/10">
              <Icon d={PATHS.external} />
              <span className="hidden lg:inline">{t("viewLive")}</span>
            </a>
          ) : null}
          <Button type="button" size="sm" disabled={busy || (!pageChanged && !lookChanged)} onClick={() => setDialog("publish")} data-testid="pb-publish">
            {pageChanged || lookChanged ? t("publish") : t("publishNothing")}
          </Button>
          <button type="button" onClick={() => setRightOpen((o) => !o)} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10" title={t("toggleRight")} aria-label={t("toggleRight")} aria-pressed={rightOpen}>
            <Icon d={PATHS.panelEnd} />
          </button>
        </div>
      </header>

      <div className={cn("grid min-h-0", leftOpen && rightOpen ? "grid-cols-[17rem_minmax(0,1fr)_20rem] 2xl:grid-cols-[19rem_minmax(0,1fr)_22rem]" : leftOpen ? "grid-cols-[17rem_minmax(0,1fr)]" : rightOpen ? "grid-cols-[minmax(0,1fr)_20rem]" : "grid-cols-1")}>
        {/* Left: elements, layers, pages, site-wide settings */}
        {leftOpen ? (
          <aside className="flex min-h-0 flex-col border-e bg-card" aria-label={t("leftPanel")}>
            <div role="tablist" aria-label={t("leftPanel")} className="grid grid-cols-4 border-b">
              {(["elements", "layers", "pages", "global"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={leftTab === k}
                  onClick={() => setLeftTab(k)}
                  title={t(`left.${k}`)}
                  className={cn("-mb-px flex flex-col items-center gap-0.5 border-b-2 py-2 text-[11px]", leftTab === k ? "border-brand-orange-strong font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                  data-testid={`pb-left-${k}`}
                >
                  <Icon d={k === "global" ? PATHS.globe : PATHS[k]} />
                  {t(`left.${k}`)}
                </button>
              ))}
            </div>
            {leftTab === "elements" ? (
              <>
                {missingNatives.length ? (
                  <div className="space-y-1.5 border-b p-3">
                    <p className="text-xs font-semibold text-muted-foreground">{t("native.missing")}</p>
                    {missingNatives.map((k) => (
                      <button key={k} type="button" onClick={() => insertAt(nativeNode(k, page.natives.indexOf(k)), null)} className="flex h-8 w-full items-center gap-1.5 rounded-md border border-dashed px-2 text-xs hover:bg-accent">
                        <Icon d={PATHS.plus} className="size-3.5" />
                        {nativeLabel(k)}
                      </button>
                    ))}
                  </div>
                ) : null}
                <Palette onDragStart={startPaletteDrag} onAdd={(n) => insertAt(n, null)} typeLabel={typeLabel} />
              </>
            ) : null}
            {leftTab === "layers" ? (
              <Layers
                nodes={doc.nodes}
                selected={selected}
                label={nodeLabel}
                onSelect={(id) => select(id, true)}
                onRename={(id, label) =>
                  setDoc((d) =>
                    updateNode(d, id, (n) => {
                      const next: Node = { ...n, label };
                      if (!label) delete next.label;
                      return next;
                    }),
                  )
                }
                onMove={(id, drop) =>
                  setDoc((d) => {
                    if (drop.where === "inside") {
                      const target = findNode(d.nodes, drop.id);
                      return moveNode(d, id, drop.id, target?.children?.length ?? 0);
                    }
                    const at = locate(d.nodes, drop.id);
                    return at ? moveNode(d, id, at.parent, at.index + (drop.where === "after" ? 1 : 0)) : d;
                  })
                }
              />
            ) : null}
            {leftTab === "pages" ? (
              <PagesPanel
                pages={pages}
                current={page.id}
                locale={locale}
                report={report}
                onOpen={(id) => void openPage(id)}
                onChanged={(open) => {
                  if (open) void openPage(open);
                  else router.refresh();
                }}
              />
            ) : null}
            {leftTab === "global" ? <GlobalPanel look={look} onChange={setLook} env={env} onOpenRegion={openRegion} content={globalContent} /> : null}
          </aside>
        ) : null}

        {/* Centre: the page */}
        <section className="relative min-h-0" aria-label={t("canvas.title")}>
          {notice ? (
            <div role={notice.tone === "error" ? "alert" : "status"} className={cn("absolute inset-x-3 top-3 z-10 mx-auto flex max-w-2xl items-start gap-2 rounded-lg px-3 py-2 text-sm leading-6 shadow-lg", notice.tone === "error" ? "bg-destructive text-white" : "bg-success text-white")} data-testid="pb-notice">
              <p className="flex-1">
                {notice.text}{" "}
                {notice.mfa ? (
                  <Link href={`/admin/mfa?next=${encodeURIComponent(`/admin/builder?page=${page.id}`)}`} className="font-semibold underline">
                    {t("verifyNow")}
                  </Link>
                ) : null}
                {notice.nodeId ? (
                  <button type="button" className="font-semibold underline" onClick={() => select(notice.nodeId!, true)}>
                    {t("show")}
                  </button>
                ) : null}
                {saveState === "conflict" ? (
                  <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
                    {t("reload")}
                  </button>
                ) : null}
              </p>
              <button type="button" onClick={() => setNotice(null)} aria-label={t("close")} className="inline-flex size-6 items-center justify-center rounded hover:bg-white/20">
                <Icon d={PATHS.close} className="size-3.5" />
              </button>
            </div>
          ) : null}
          {src ? (
            <CanvasFrame ref={canvas} src={src} pageId={page.id} device={device} state={canvasState} look={lookMessage} onMessage={onCanvas} />
          ) : (
            <p className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{t("canvas.noSample")}</p>
          )}
        </section>

        {/* Right: settings */}
        {rightOpen ? (
          <aside className="flex min-h-0 flex-col border-s bg-card" aria-label={t("inspector")}>
            <PanelGuard resetKey={`${selected}:${rightTab}`} message={t("errors.panel")} retry={t("canvas.retry")}>
            {selectedNode ? (
              <NodeInspector
                key={selectedNode.id}
                node={selectedNode}
                typeLabel={selectedNode.type === "native" ? nativeLabel(String(selectedNode.props.key)) : typeLabel(selectedNode.type)}
                tab={rightTab}
                onTab={setRightTab}
                device={device}
                env={env}
                onUpload={upload}
                onChange={(fn) => setDoc((d) => updateNode(d, selectedNode.id, fn))}
                legacy={{ look, texts: lookData.texts, lookKeys, content: lookContent, onLookChange: setLook }}
                commands={{
                  parent: locate(doc.nodes, selectedNode.id)?.parent ? selectParent : null,
                  duplicate: selectedNode.type === "native" ? null : duplicateSelected,
                  copy: copySelected,
                  paste: hasClipboard() ? paste : null,
                  remove: () => removeSelected(),
                }}
              />
            ) : (
              <PageInspector
                settings={doc.settings}
                region={region}
                env={env}
                onChange={(settings) => setDoc((d) => ({ ...d, settings }))}
                legacyCss={
                  ownLookCss
                    ? { value: look.pages[ownLookCss]?.css ?? "", onChange: (css) => setLook((d) => ({ ...d, pages: { ...d.pages, [ownLookCss]: { ...(d.pages[ownLookCss] ?? {}), css: css || undefined } } })) }
                    : null
                }
              />
            )}
            </PanelGuard>
          </aside>
        ) : null}
      </div>

      {ghost ? (
        <div className="pointer-events-none fixed z-[100] rounded-lg bg-brand-charcoal px-3 py-1.5 text-xs font-semibold text-white shadow-xl" style={{ top: ghost.y + 12, insetInlineStart: 0, transform: `translateX(${ghost.x + 12}px)` }} dir="auto">
          {ghost.label}
        </div>
      ) : null}

      <ConfirmDialog open={dialog === "publish"} title={t("publishDialog.title")} confirmLabel={t("publishDialog.confirm")} cancelLabel={t("cancel")} onCancel={() => setDialog(null)} onConfirm={() => void publish()} testId="pb-publish-dialog">
        <p>{t("publishDialog.text")}</p>
        <ul className="list-disc ps-5 font-medium text-foreground">
          {pageChanged ? <li>{pageTitle}</li> : null}
          {lookChanged ? <li>{t("publishDialog.site")}</li> : null}
        </ul>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "unlock"}
        title={t("unlock.title")}
        confirmLabel={t("unlock.confirm")}
        cancelLabel={t("cancel")}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setCodeUnlocked(true);
          setDialog(null);
        }}
        testId="pb-unlock-dialog"
      >
        <p>{t("unlock.text")}</p>
        <p>{t("unlock.safety")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "removeNative"}
        title={t("native.removeTitle")}
        confirmLabel={t("commands.remove")}
        cancelLabel={t("cancel")}
        tone="danger"
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          removeSelected(true);
        }}
        testId="pb-remove-native"
      >
        <p>{t("native.removeText")}</p>
      </ConfirmDialog>
      <HistoryDialog open={dialog === "history"} pageTitle={pageTitle} page={page.history} site={lookData.history} locale={locale} busy={busy} onRestorePage={(n) => void restorePage(n)} onRestoreSite={(n) => void restoreSite(n)} onClose={() => setDialog(null)} />
    </div>
  );
}

/** Whether the canvas may edit this field in place: only a top-level text field the element defines. */
function inlineField(doc: { nodes: readonly Node[] }, id: string, field: string, kinds: string[]): boolean {
  const node = findNode(doc.nodes, id);
  const def = node && elementDef(node.type);
  return !!def?.fields.some((f) => f.key === field && kinds.includes(f.kind));
}

/** A settings panel that fails to draw (an unexpected stored value) shows a short message instead of closing the editor. */
class PanelGuard extends Component<{ resetKey: string; message: string; retry: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidUpdate(prev: { resetKey: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="space-y-3 p-4 text-sm text-muted-foreground" role="alert">
        <p>{this.props.message}</p>
        <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted" onClick={() => this.setState({ failed: false })}>
          {this.props.retry}
        </button>
      </div>
    );
  }
}
