"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ToPreview } from "@/components/look/preview-protocol";
import { LOOK_PREVIEW_PARAM } from "@/components/look/preview-protocol";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/i18n/dates";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { publishAction, restoreAction, saveDraftAction, type EditorActionResult } from "@/modules/appearance/api/appearance-actions";
import { checkCss, checkText, cleanDocument, documentCss, pageCss, pagesShownWith, type LookDocument, type Style } from "@/modules/appearance/domain/document";
import { DEVICES, LOOK_PAGES, TOKEN_DEFAULTS, TOKENS, pageDef, type Device, type LookElement, type PageGroup, type PageKey } from "@/modules/appearance/domain/registry";
import type { EditorData } from "@/modules/appearance/service/appearance";
import { CodePanel } from "./code-panel";
import { ConfirmDialog } from "./confirm-dialog";
import { PreviewFrame } from "./preview-frame";
import { StyleControls } from "./style-controls";
import { TextPanel } from "./text-panel";

type Tab = "elements" | "colors" | "texts" | "content" | "code";
type SaveState = "saved" | "saving" | "error" | "mfa" | "conflict" | "invalid";

const GROUPS: PageGroup[] = ["layout", "store", "info", "auth"];
const LAYOUT_PAGES: PageKey[] = ["site", "header", "topbar", "footer"];

/** Which editor page a store path belongs to (the preview follows links clicked in it). */
function pageForPath(path: string): PageKey | null {
  const p = path.replace(/^\/(fa|en)(?=\/|$)/, "") || "/";
  if (p === "/") return "home";
  if (p === "/shop") return "shop";
  if (p.startsWith("/c/")) return "category";
  if (p.startsWith("/p/")) return "product";
  if (p === "/search") return "search";
  if (p === "/cart") return "cart";
  if (p === "/checkout") return "checkout";
  if (p === "/about") return "about";
  if (p === "/contact") return "contact";
  if (p.startsWith("/pages/")) return "infoPage";
  if (p === "/login") return "customerLogin";
  if (p.startsWith("/admin/")) return "adminLogin";
  return null;
}

/** What may be saved: wording and CSS that would be refused are left out (the field shows why), so the rest still saves. */
function forSave(doc: LookDocument, saved: LookDocument, texts: Map<string, { fa: string; en: string }>): LookDocument {
  const text: LookDocument["text"] = {};
  for (const [key, v] of Object.entries(doc.text)) {
    const base = texts.get(key);
    if (!base) continue;
    const kept: { fa?: string; en?: string } = {};
    for (const l of ["fa", "en"] as const) if (v[l] && checkText(v[l]!, base[l]) === null) kept[l] = v[l];
    text[key] = kept;
  }
  const pages: LookDocument["pages"] = {};
  for (const [key, look] of Object.entries(doc.pages) as [PageKey, NonNullable<LookDocument["pages"][PageKey]>][]) {
    const css = look.css && checkCss(look.css) !== null ? saved.pages[key]?.css : look.css;
    pages[key] = { ...look, css };
  }
  return cleanDocument({ ...doc, pages, text });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function changedPages(a: LookDocument, b: LookDocument, texts: EditorData["texts"]): PageKey[] {
  return LOOK_PAGES.map((p) => p.key).filter((key) => {
    if (!same(a.pages[key] ?? {}, b.pages[key] ?? {})) return true;
    if (key === "site" && !same(a.tokens, b.tokens)) return true;
    return texts[key].some((e) => !same(a.text[e.key] ?? {}, b.text[e.key] ?? {}));
  });
}

const icon = (d: ReactNode, className = "size-4") => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);
const DEVICE_ICON: Record<Device, ReactNode> = {
  desktop: icon(<><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></>),
  tablet: icon(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M11 18h2" /></>),
  mobile: icon(<><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></>),
};
const PICK_ICON = icon(<><path d="M4 4l7 17 2.5-7.5L21 11z" /></>);
const UNDO_ICON = icon(<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />);
const REDO_ICON = icon(<path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />);

export function AppearanceEditor({ data, paths, content, renderedAt }: { data: EditorData; paths: Record<PageKey, string | null>; content: Record<PageKey, ReactNode[]>; renderedAt: number }) {
  const t = useTranslations("AdminAppearance");
  const locale = useLocale() === "en" ? "en" : "fa";

  const [doc, setDocState] = useState<LookDocument>(data.draft);
  const [published, setPublished] = useState({ doc: data.published, no: data.publishedNo, at: data.publishedAt });
  const versionRef = useRef(data.version);
  const savedRef = useRef<LookDocument>(data.draft);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [page, setPage] = useState<PageKey>("home");
  const [previewPage, setPreviewPage] = useState<PageKey>("home");
  const [device, setDevice] = useState<Device>("desktop");
  const [previewLocale, setPreviewLocale] = useState<"fa" | "en">(locale);
  const [tab, setTab] = useState<Tab>("elements");
  const [selected, setSelected] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [codeUnlocked, setCodeUnlocked] = useState<Set<PageKey>>(new Set());
  const [dialog, setDialog] = useState<null | "publish" | "history" | "resetPublished" | "resetDefault">(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string; mfa?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const past = useRef<LookDocument[]>([]);
  const future = useRef<LookDocument[]>([]);
  const [, forceHistory] = useState(0);

  const textMap = useMemo(() => {
    const m = new Map<string, { fa: string; en: string }>();
    for (const list of Object.values(data.texts)) for (const e of list) m.set(e.key, { fa: e.fa, en: e.en });
    return m;
  }, [data.texts]);

  const setDoc = useCallback((update: (d: LookDocument) => LookDocument) => {
    setDocState((d) => {
      const next = update(d);
      if (same(next, d)) return d;
      past.current = [...past.current.slice(-49), d];
      future.current = [];
      forceHistory((n) => n + 1);
      return next;
    });
  }, []);
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(doc);
    setDocState(prev);
    forceHistory((n) => n + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(doc);
    setDocState(next);
    forceHistory((n) => n + 1);
  };

  // Content forms saved: the server rendered again, so reload the preview to show them.
  const firstRender = useRef(renderedAt);
  useEffect(() => {
    if (renderedAt !== firstRender.current) setReloadKey((k) => k + 1);
  }, [renderedAt]);

  // Saving ------------------------------------------------------------------------------------
  const inFlight = useRef<Promise<void> | null>(null);
  const report = useCallback(
    (r: EditorActionResult): boolean => {
      if (r.ok) return true;
      if (r.error === "mfa_required") {
        setSaveState("mfa");
        setNotice({ tone: "error", text: t("errors.mfa_required"), mfa: true });
      } else if (r.error === "conflict") {
        setSaveState("conflict");
        setNotice({ tone: "error", text: t("errors.conflict") });
      } else {
        setSaveState(r.error === "invalid" ? "invalid" : "error");
        setNotice({ tone: "error", text: t.has(`errors.${r.error}`) ? t(`errors.${r.error}`) : t("errors.unexpected") });
      }
      return false;
    },
    [t],
  );

  const save = useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    const body = forSave(doc, savedRef.current, textMap);
    if (same(body, cleanDocument(savedRef.current)) && versionRef.current > 0) {
      setSaveState("saved");
      return true;
    }
    setSaveState("saving");
    let ok = false;
    const run = (async () => {
      const r = await saveDraftAction(locale, body, versionRef.current);
      if (r.ok && r.version !== undefined) {
        versionRef.current = r.version;
        savedRef.current = body;
        setSaveState("saved");
        setNotice((n) => (n?.mfa || n?.tone === "error" ? null : n));
        ok = true;
      } else report(r);
    })();
    inFlight.current = run;
    try {
      await run;
    } catch {
      setSaveState("error");
    } finally {
      inFlight.current = null;
    }
    return ok;
  }, [doc, locale, report, textMap]);

  useEffect(() => {
    if (saveState === "conflict") return;
    const body = forSave(doc, savedRef.current, textMap);
    if (same(body, cleanDocument(savedRef.current)) && versionRef.current > 0) return;
    const timer = window.setTimeout(() => void save(), 900);
    return () => window.clearTimeout(timer);
  }, [doc, save, saveState, textMap]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveState !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  // Editing helpers ---------------------------------------------------------------------------
  const def = pageDef(page);
  const elements = def.elements as readonly LookElement[];
  const look = doc.pages[page] ?? {};
  const changeStyle = (key: string, next: Style) =>
    setDoc((d) => {
      const pageLook = d.pages[page] ?? {};
      const el = { ...(pageLook.elements?.[key] ?? {}), [device]: next };
      return { ...d, pages: { ...d.pages, [page]: { ...pageLook, elements: { ...(pageLook.elements ?? {}), [key]: el } } } };
    });
  const changeCss = (css: string) => setDoc((d) => ({ ...d, pages: { ...d.pages, [page]: { ...(d.pages[page] ?? {}), css } } }));
  const changeText = (key: string, l: "fa" | "en", value: string) => setDoc((d) => ({ ...d, text: { ...d.text, [key]: { ...(d.text[key] ?? {}), [l]: value } } }));
  const changeToken = (key: string, value: string | number | undefined) =>
    setDoc((d) => {
      const tokens = { ...d.tokens } as Record<string, string | number | undefined>;
      if (value === undefined || value === "") delete tokens[key];
      else tokens[key] = value;
      return { ...d, tokens: tokens as LookDocument["tokens"] };
    });

  const resetPage = (to: "published" | "default") =>
    setDoc((d) => {
      const source = to === "published" ? published.doc : ({ v: 1, tokens: {}, pages: {}, text: {} } as LookDocument);
      const pages = { ...d.pages, [page]: source.pages[page] };
      const text = { ...d.text };
      for (const e of data.texts[page]) {
        if (source.text[e.key]) text[e.key] = source.text[e.key]!;
        else delete text[e.key];
      }
      return { ...d, pages, text, tokens: page === "site" ? { ...source.tokens } : d.tokens };
    });

  // Preview -----------------------------------------------------------------------------------
  const layoutPage = LAYOUT_PAGES.includes(page);
  const shownPages = useMemo<PageKey[]>(() => (layoutPage ? [...pagesShownWith(previewPage)] : pagesShownWith(page)), [layoutPage, page, previewPage]);
  const previewCss = useMemo(() => documentCss(forSave(doc, savedRef.current, textMap), shownPages), [doc, shownPages, textMap]);
  const elementLabel = useCallback((key: string) => (t.has(`elements.${page}.${key}`) ? t(`elements.${page}.${key}`) : key), [page, t]);
  const message = useMemo<ToPreview>(() => {
    const texts: ToPreview["texts"] = [];
    const keys = new Set([...Object.keys(doc.text), ...Object.keys(published.doc.text)]);
    for (const key of keys) {
      const base = textMap.get(key);
      if (!base) continue;
      const pub = published.doc.text[key]?.[previewLocale] || base[previewLocale];
      const draft = doc.text[key]?.[previewLocale];
      const to = draft && checkText(draft, base[previewLocale]) === null ? draft : base[previewLocale];
      if (pub !== to) texts.push({ from: pub, to });
    }
    return {
      type: "clicksp-look:update",
      css: previewCss,
      texts,
      elements: elements.map((e) => ({ key: e.key, selector: e.selector, label: elementLabel(e.key) })),
      selected: tab === "elements" ? selected : null,
      pick,
    };
  }, [doc.text, published.doc.text, textMap, previewLocale, previewCss, elements, elementLabel, tab, selected, pick]);

  const previewPath = paths[layoutPage ? "home" : page];
  const src = previewPath ? `/${previewLocale}${previewPath}${previewPath.includes("?") ? "&" : "?"}${LOOK_PREVIEW_PARAM}=1&r=${reloadKey}` : null;

  const choosePage = (key: PageKey) => {
    setPage(key);
    setPreviewPage(LAYOUT_PAGES.includes(key) ? "home" : key);
    setSelected(null);
    setPick(false);
    const d = pageDef(key);
    if (tab === "colors" && key !== "site") setTab("elements");
    if (tab === "content" && !d.content?.length) setTab("elements");
  };

  // Publishing --------------------------------------------------------------------------------
  const changed = useMemo(() => changedPages(published.doc, forSave(doc, savedRef.current, textMap), data.texts), [published.doc, doc, textMap, data.texts]);

  const publish = async () => {
    setDialog(null);
    setBusy(true);
    try {
      if (!(await save())) return;
      const r = await publishAction(locale, versionRef.current);
      if (r.ok) {
        setPublished({ doc: savedRef.current, no: r.revisionNo ?? null, at: new Date() });
        setNotice({ tone: "ok", text: t("published", { number: r.revisionNo ?? 0 }) });
        setReloadKey((k) => k + 1);
      } else report(r);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (revisionNo: number) => {
    setDialog(null);
    setBusy(true);
    try {
      if (!(await save())) return;
      const r = await restoreAction(locale, revisionNo, versionRef.current);
      if (report(r)) {
        // The draft now holds that version: reload the editor with it.
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const pageName = (key: PageKey) => t(`pages.${key}.name`);
  const selectedEl = elements.find((e) => e.key === selected) ?? null;
  const tabs: Tab[] = ["elements", ...(page === "site" ? (["colors"] as Tab[]) : []), "texts", ...(def.content?.length ? (["content"] as Tab[]) : []), "code"];
  const statusText = { saved: t("status.saved"), saving: t("status.saving"), error: t("status.error"), mfa: t("status.mfa"), conflict: t("status.conflict"), invalid: t("status.invalid") }[saveState];

  return (
    <div className="grid h-dvh grid-rows-[auto_1fr] bg-muted text-foreground" data-testid="look-editor">
      {/* Toolbar */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-black/20 bg-secondary px-3 py-2 text-secondary-foreground">
        <Link href="/admin" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-brand-offwhite/80 hover:bg-white/10 hover:text-brand-offwhite">
          {icon(<path d="m9 6 6 6-6 6" />, "size-4 ltr:rotate-180")}
          {t("back")}
        </Link>
        <h1 className="text-base font-bold" data-testid="look-heading">
          {t("title")}
        </h1>
        <label className="sr-only" htmlFor="look-page">
          {t("pageLabel")}
        </label>
        <select
          id="look-page"
          value={page}
          onChange={(e) => choosePage(e.target.value as PageKey)}
          className="h-9 min-w-44 rounded-lg border border-white/15 bg-white/10 px-2 text-sm text-brand-offwhite [&_option]:text-foreground"
          data-testid="look-page"
        >
          {GROUPS.map((g) => (
            <optgroup key={g} label={t(`groups.${g}`)}>
              {LOOK_PAGES.filter((p) => p.group === g).map((p) => (
                <option key={p.key} value={p.key}>
                  {pageName(p.key)}
                  {changed.includes(p.key) ? ` • ${t("changedMark")}` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <div role="radiogroup" aria-label={t("deviceLabel")} className="flex items-center gap-0.5 rounded-lg bg-white/10 p-0.5">
          {DEVICES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={device === d}
              onClick={() => setDevice(d)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors", device === d ? "bg-brand-offwhite text-brand-charcoal" : "text-brand-offwhite/80 hover:bg-white/10")}
              data-testid={`look-device-${d}`}
            >
              {DEVICE_ICON[d]}
              {t(`devices.${d}`)}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label={t("previewLanguage")} className="flex items-center gap-0.5 rounded-lg bg-white/10 p-0.5">
          {(["fa", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={previewLocale === l}
              onClick={() => setPreviewLocale(l)}
              className={cn("h-8 rounded-md px-2.5 text-xs font-medium transition-colors", previewLocale === l ? "bg-brand-offwhite text-brand-charcoal" : "text-brand-offwhite/80 hover:bg-white/10")}
            >
              {t(`languages.${l}`)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={undo} disabled={past.current.length === 0} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10 disabled:opacity-40" aria-label={t("undo")} title={t("undo")}>
            {UNDO_ICON}
          </button>
          <button type="button" onClick={redo} disabled={future.current.length === 0} className="inline-flex size-9 items-center justify-center rounded-lg text-brand-offwhite/80 hover:bg-white/10 disabled:opacity-40" aria-label={t("redo")} title={t("redo")}>
            {REDO_ICON}
          </button>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <span role="status" className={cn("text-xs", saveState === "saved" ? "text-brand-offwhite/70" : saveState === "saving" ? "text-brand-silver" : "text-[#ffb08a]")} data-testid="look-save-state">
            {statusText}
          </span>
          <Button type="button" variant="ghost" size="sm" className="text-brand-offwhite hover:bg-white/10 hover:text-brand-offwhite" onClick={() => setDialog("history")} data-testid="look-history">
            {t("history.open")}
          </Button>
          <Button type="button" size="sm" disabled={busy || changed.length === 0} onClick={() => setDialog("publish")} data-testid="look-publish">
            {changed.length ? t("publishCount", { count: changed.length }) : t("publishNothing")}
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[23rem_minmax(0,1fr)] lg:grid-rows-1 xl:grid-cols-[26rem_minmax(0,1fr)]">
        {/* Inspector */}
        <aside className="flex min-h-0 flex-col border-b bg-card lg:border-e lg:border-b-0" aria-label={t("inspector")}>
          <div className="space-y-1 border-b px-4 py-3">
            <p className="text-base font-bold" data-testid="look-page-name">
              {pageName(page)}
            </p>
            <p className="text-xs leading-5 text-muted-foreground">{t(`pages.${page}.help`)}</p>
          </div>
          <div role="tablist" aria-label={t("tabsLabel")} className="flex gap-1 overflow-x-auto border-b px-3 pt-2">
            {tabs.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => {
                  setTab(k);
                  if (k !== "elements") setPick(false);
                }}
                className={cn("-mb-px shrink-0 border-b-2 px-2.5 pb-2 text-sm transition-colors", tab === k ? "border-brand-orange-strong font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                data-testid={`look-tab-${k}`}
              >
                {t(`tabs.${k}`)}
              </button>
            ))}
          </div>
          {notice ? (
            <div role={notice.tone === "error" ? "alert" : "status"} className={cn("mx-3 mt-3 rounded-lg px-3 py-2 text-sm leading-6", notice.tone === "error" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success")} data-testid="look-notice">
              {notice.text}{" "}
              {notice.mfa ? (
                <Link href={`/admin/mfa?next=${encodeURIComponent("/admin/appearance")}`} className="font-semibold underline">
                  {t("verifyNow")}
                </Link>
              ) : null}
              {saveState === "conflict" ? (
                <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
                  {t("reload")}
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4" role="tabpanel">
            {tab === "elements" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs leading-5 text-muted-foreground">{t(`deviceHelp.${device}`)}</p>
                  <Button type="button" variant={pick ? "default" : "outline"} size="sm" aria-pressed={pick} onClick={() => setPick((p) => !p)} data-testid="look-pick">
                    {PICK_ICON}
                    {pick ? t("pickOn") : t("pick")}
                  </Button>
                </div>
                {selectedEl ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2">
                      <span className="text-sm font-semibold" data-testid="look-selected">
                        {elementLabel(selectedEl.key)}
                      </span>
                      <button type="button" onClick={() => setSelected(null)} className="text-xs text-brand-orange-strong underline-offset-4 hover:underline">
                        {t("allElements")}
                      </button>
                    </div>
                    <StyleControls values={look.elements?.[selectedEl.key] ?? {}} device={device} movable={Boolean(selectedEl.movable)} onChange={(next) => changeStyle(selectedEl.key, next)} />
                  </div>
                ) : (
                  <ul className="space-y-1" data-testid="look-elements">
                    {elements.map((e) => {
                      const has = Object.values(look.elements?.[e.key] ?? {}).some((s) => s && Object.keys(s).length > 0);
                      return (
                        <li key={e.key}>
                          <button type="button" onClick={() => setSelected(e.key)} className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 text-start text-sm transition-colors hover:bg-accent" data-testid="look-element">
                            <span>{elementLabel(e.key)}</span>
                            {has ? <span className="size-2 shrink-0 rounded-full bg-brand-orange-strong" aria-label={t("changedMark")} /> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Button type="button" variant="outline" size="sm" onClick={() => setDialog("resetPublished")}>
                    {t("reset.toPublished")}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setDialog("resetDefault")} data-testid="look-reset-default">
                    {t("reset.toDefault")}
                  </Button>
                </div>
              </div>
            ) : null}

            {tab === "colors" ? (
              <div className="space-y-3">
                <p className="text-xs leading-6 text-muted-foreground">{t("colors.help")}</p>
                {TOKENS.map((k) => {
                  const value = doc.tokens[k];
                  return (
                    <div key={k} className="grid grid-cols-[1fr_auto] items-center gap-2">
                      <label htmlFor={`look-token-${k}`} className={cn("text-sm", value ? "font-semibold" : "text-muted-foreground")}>
                        {t(`colors.tokens.${k}`)}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input id={`look-token-${k}`} type="color" value={value ?? TOKEN_DEFAULTS[k]} onChange={(e) => changeToken(k, e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-input bg-background p-1" data-testid={`look-token-${k}`} />
                        <button type="button" disabled={!value} onClick={() => changeToken(k, undefined)} className="h-9 rounded-md px-2 text-xs text-brand-orange-strong disabled:invisible">
                          {t("colors.builtIn")}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {(["baseSize", "radius"] as const).map((k) => (
                  <div key={k} className="grid grid-cols-[1fr_7rem] items-center gap-2 border-t pt-3">
                    <label htmlFor={`look-token-${k}`} className="text-sm">
                      {t(`colors.${k}`)}
                    </label>
                    <input
                      id={`look-token-${k}`}
                      type="number"
                      dir="ltr"
                      min={k === "baseSize" ? 12 : 0}
                      max={k === "baseSize" ? 22 : 32}
                      value={doc.tokens[k] ?? ""}
                      placeholder={k === "baseSize" ? "16" : "10"}
                      onChange={(e) => {
                        const n = Math.round(Number(e.target.value));
                        changeToken(k, e.target.value === "" ? undefined : Math.min(k === "baseSize" ? 22 : 32, Math.max(k === "baseSize" ? 12 : 0, n)));
                      }}
                      className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm tabular-nums"
                    />
                  </div>
                ))}
              </div>
            ) : null}

            {tab === "texts" ? <TextPanel entries={data.texts[page]} text={doc.text} onChange={changeText} /> : null}

            {tab === "content" ? (
              <div className="space-y-6">
                <p className="text-xs leading-6 text-muted-foreground">{t("contentHelp")}</p>
                {content[page]}
              </div>
            ) : null}

            {tab === "code" ? (
              <CodePanel
                pageName={pageName(page)}
                css={look.css ?? ""}
                publishedCss={published.doc.pages[page]?.css ?? ""}
                generated={pageCss(page, { elements: look.elements })}
                unlocked={codeUnlocked.has(page)}
                onUnlock={() => setCodeUnlocked((s) => new Set(s).add(page))}
                onChange={changeCss}
              />
            ) : null}
          </div>
        </aside>

        {/* Live preview */}
        <section className="min-h-0" aria-label={t("preview.title")}>
          <PreviewFrame
            src={src}
            device={device}
            message={message}
            onReady={(path) => {
              const p = pageForPath(path);
              if (!p) return;
              if (layoutPage) setPreviewPage(p);
              else if (p !== page) choosePage(p);
            }}
            onPick={(key) => {
              setSelected(key);
              setTab("elements");
              setPick(false);
            }}
          />
        </section>
      </div>

      <ConfirmDialog
        open={dialog === "publish"}
        title={t("publishDialog.title")}
        confirmLabel={t("publishDialog.confirm")}
        cancelLabel={t("cancel")}
        onCancel={() => setDialog(null)}
        onConfirm={() => void publish()}
        testId="look-publish-dialog"
      >
        <p>{t("publishDialog.text")}</p>
        <p className="font-medium text-foreground">{changed.map(pageName).join("، ")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "resetPublished" || dialog === "resetDefault"}
        title={t(dialog === "resetDefault" ? "reset.defaultTitle" : "reset.publishedTitle", { page: pageName(page) })}
        confirmLabel={t("reset.confirm")}
        cancelLabel={t("cancel")}
        tone="danger"
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          resetPage(dialog === "resetDefault" ? "default" : "published");
          setDialog(null);
        }}
        testId="look-reset-dialog"
      >
        <p>{t(dialog === "resetDefault" ? "reset.defaultText" : "reset.publishedText")}</p>
      </ConfirmDialog>
      <HistoryDialog open={dialog === "history"} onClose={() => setDialog(null)} history={data.history} current={published.no} onRestore={(n) => void restore(n)} />
    </div>
  );
}

function HistoryDialog({ open, onClose, history, current, onRestore }: { open: boolean; onClose: () => void; history: EditorData["history"]; current: number | null; onRestore: (n: number) => void }) {
  const t = useTranslations("AdminAppearance.history");
  const tc = useTranslations("AdminAppearance");
  const locale = useLocale() === "en" ? "en" : "fa";
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-[0_24px_64px_rgb(0_0_0/0.28)] backdrop:bg-brand-charcoal/50"
      data-testid="look-history-dialog"
    >
      <div className="space-y-2 border-b p-6">
        <h2 className="text-lg font-bold">{t("title")}</h2>
        <p className="text-sm leading-7 text-muted-foreground">{t("help")}</p>
      </div>
      <ul className="max-h-[50vh] divide-y overflow-y-auto">
        {history.length === 0 ? <li className="p-6 text-sm text-muted-foreground">{t("empty")}</li> : null}
        {history.map((h) => (
          <li key={h.revisionNo} className="flex items-center justify-between gap-3 px-6 py-3">
            <div className="text-sm">
              <p className="font-medium">
                {t("version", { number: h.revisionNo })}
                {h.revisionNo === current ? <span className="ms-2 rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">{t("live")}</span> : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDate(new Date(h.publishedAt), locale, { dateStyle: "medium", timeStyle: "short" })}
                {h.by ? ` · ${h.by}` : ""}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onRestore(h.revisionNo)}>
              {t("restore")}
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex justify-end border-t bg-muted/60 px-6 py-4">
        <Button type="button" variant="outline" onClick={onClose}>
          {tc("close")}
        </Button>
      </div>
    </dialog>
  );
}
