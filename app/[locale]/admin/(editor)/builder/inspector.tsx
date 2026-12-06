"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { checkCss, type LookDocument } from "@/modules/appearance/domain/document";
import { pageDef, type LookElement, type PageKey as LookPageKey } from "@/modules/appearance/domain/registry";
import type { EditorData } from "@/modules/appearance/service/appearance";
import { DOC_LIMITS, type Action, type Node, type PageSettings } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import type { Device } from "@/modules/pagebuilder/domain/style";
import { cn } from "@/lib/utils/cn";
import { ContentFields, type FieldEnv } from "./fields";
import { StyleControls } from "./legacy/style-controls";
import { TextPanel } from "./legacy/text-panel";
import { HoverPanel, StylePanel } from "./style-panel";
import { area, control, Icon, iconButton, LocaleInputs, PATHS, Row, Section, Segmented, Toggle } from "./ui";

/** The right-hand panel: settings of the selected element, or of the page when nothing is selected. */

export type InspectorTab = "content" | "style" | "advanced";

export type LegacyEnv = {
  look: LookDocument;
  texts: EditorData["texts"];
  lookKeys: readonly LookPageKey[];
  content: Partial<Record<LookPageKey, ReactNode[]>>;
  onLookChange: (fn: (d: LookDocument) => LookDocument) => void;
};

export function NodeInspector({
  node,
  typeLabel,
  tab,
  onTab,
  device,
  onChange,
  env,
  legacy,
  onUpload,
  commands,
}: {
  node: Node;
  typeLabel: string;
  tab: InspectorTab;
  onTab: (t: InspectorTab) => void;
  device: Device;
  onChange: (fn: (n: Node) => Node) => void;
  env: FieldEnv;
  legacy: LegacyEnv;
  onUpload: (file: File) => Promise<string | null>;
  commands: { parent: (() => void) | null; duplicate: (() => void) | null; copy: () => void; paste: (() => void) | null; remove: () => void };
}) {
  const t = useTranslations("BuilderEditor");
  const def = elementDef(node.type);
  const native = node.type === "native";
  const tools: [string, string, (() => void) | null][] = [
    [t("commands.parent"), PATHS.up, commands.parent],
    [t("commands.duplicate"), PATHS.duplicate, commands.duplicate],
    [t("commands.copy"), PATHS.copy, native ? null : commands.copy],
    [t("commands.paste"), PATHS.paste, commands.paste],
    [t("commands.remove"), PATHS.trash, commands.remove],
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="pb-inspector">
      <div className="flex items-center gap-1 border-b px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold" data-testid="pb-selected">
            {node.label || typeLabel}
          </p>
          {node.label ? <p className="truncate text-[11px] text-muted-foreground">{typeLabel}</p> : null}
        </div>
        {tools.map(([label, d, fn]) => (
          <button key={label} type="button" disabled={!fn} onClick={() => fn?.()} title={label} aria-label={label} className={iconButton}>
            <Icon d={d} />
          </button>
        ))}
      </div>
      <div role="tablist" aria-label={t("inspector")} className="flex border-b px-2">
        {(["content", "style", "advanced"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => onTab(k)}
            className={cn("-mb-px flex-1 border-b-2 px-2 py-2.5 text-sm transition-colors", tab === k ? "border-brand-orange-strong font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}
            data-testid={`pb-tab-${k}`}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="tabpanel">
        {tab === "content" ? (
          native ? (
            <NativeContent legacy={legacy} />
          ) : (
            <div className="p-3">
              <ContentFields fields={def?.fields ?? []} props={node.props} env={env} onChange={(props) => onChange((n) => ({ ...n, props }))} />
            </div>
          )
        ) : null}
        {tab === "style" ? (
          <>
            {native ? <NativeStyles legacy={legacy} device={device} /> : null}
            <StylePanel style={node.style} device={device} inner={def?.inner} onUpload={onUpload} onChange={(style) => onChange((n) => withOptional(n, "style", style))} />
            {def?.inner?.length ? <p className="px-3 py-2 text-[11px] leading-5 text-muted-foreground">{t("style.innerNote")}</p> : null}
          </>
        ) : null}
        {tab === "advanced" ? <AdvancedPanel node={node} onChange={onChange} env={env} /> : null}
      </div>
    </div>
  );
}

function withOptional<K extends keyof Node>(n: Node, key: K, value: Node[K] | undefined): Node {
  const next = { ...n };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function AdvancedPanel({ node, onChange, env }: { node: Node; onChange: (fn: (n: Node) => Node) => void; env: FieldEnv }) {
  const t = useTranslations("BuilderEditor");
  const [anchor, setAnchor] = useState(node.attrs?.id ?? "");
  const [classes, setClasses] = useState(node.attrs?.className ?? "");
  const setAttrs = (attrs: Node["attrs"]) => onChange((n) => withOptional(n, "attrs", attrs && (attrs.id || attrs.className) ? attrs : undefined));
  const action = node.action;
  const setAction = (a: Action | undefined) => onChange((n) => withOptional(n, "action", a));
  return (
    <div>
      <Section title={t("advanced.general")}>
        <Row label={t("advanced.label")} htmlFor="pb-label">
          <input id="pb-label" maxLength={80} value={node.label ?? ""} onChange={(e) => onChange((n) => withOptional(n, "label", e.target.value || undefined))} className={control} />
        </Row>
        <Row label={t("advanced.anchor")} htmlFor="pb-anchor" hint={t("advanced.anchorHint")}>
          <input
            id="pb-anchor"
            dir="ltr"
            value={anchor}
            onChange={(e) => {
              setAnchor(e.target.value);
              const v = e.target.value.trim();
              if (!v || /^[A-Za-z][\w-]{0,60}$/.test(v)) setAttrs({ ...node.attrs, id: v || undefined });
            }}
            className={cn(control, "font-mono text-xs", anchor && !/^[A-Za-z][\w-]{0,60}$/.test(anchor.trim()) && "border-destructive")}
          />
        </Row>
        <Row label={t("advanced.classes")} htmlFor="pb-classes">
          <input
            id="pb-classes"
            dir="ltr"
            value={classes}
            maxLength={200}
            onChange={(e) => {
              setClasses(e.target.value);
              if (/^[\w\s-]*$/.test(e.target.value)) setAttrs({ ...node.attrs, className: e.target.value.trim() || undefined });
            }}
            className={cn(control, "font-mono text-xs")}
          />
        </Row>
      </Section>
      <Section title={t("advanced.visibility")}>
        <p className="text-xs leading-5 text-muted-foreground">{t("advanced.visibilityHelp")}</p>
        {(["desktop", "tablet", "mobile"] as const).map((d) => (
          <Toggle
            key={d}
            checked={!node.hide?.[d]}
            label={t("advanced.showOn", { device: t(`devices.${d}`) })}
            onChange={(show) =>
              onChange((n) => {
                const hide = { ...(n.hide ?? {}) };
                if (show) delete hide[d];
                else hide[d] = true;
                return withOptional(n, "hide", Object.keys(hide).length ? hide : undefined);
              })
            }
          />
        ))}
      </Section>
      <Section title={t("advanced.hover")} defaultOpen={false}>
        <HoverPanel hover={node.hover} onChange={(hover) => onChange((n) => withOptional(n, "hover", hover))} />
      </Section>
      <Section title={t("advanced.action")} defaultOpen={false}>
        <p className="text-xs leading-5 text-muted-foreground">{t("advanced.actionHelp")}</p>
        <select
          aria-label={t("advanced.action")}
          value={action?.kind ?? ""}
          onChange={(e) => {
            const k = e.target.value;
            if (!k) setAction(undefined);
            else if (k === "link") setAction({ kind: "link", href: "/" });
            else if (k === "copy") setAction({ kind: "copy", text: "-" });
            else setAction({ kind: k as "scroll" | "toggle", target: "section" });
          }}
          className={control}
        >
          <option value="">{t("advanced.actions.none")}</option>
          {(["link", "scroll", "toggle", "copy"] as const).map((k) => (
            <option key={k} value={k}>
              {t(`advanced.actions.${k}`)}
            </option>
          ))}
        </select>
        {action?.kind === "link" ? (
          <div className="space-y-2">
            <input dir="ltr" defaultValue={action.href} key={node.id} onChange={(e) => /^(#[A-Za-z][\w-]*|\/(?!\/)\S*|https?:\/\/\S+|mailto:\S+|tel:[+\d\s-]+)$/i.test(e.target.value.trim()) && setAction({ ...action, href: e.target.value.trim() })} className={cn(control, "font-mono text-xs")} aria-label={t("fields.link")} />
            <Toggle checked={!!action.newTab} onChange={(v) => setAction({ ...action, newTab: v || undefined })} label={t("newTab")} />
          </div>
        ) : null}
        {action?.kind === "scroll" || action?.kind === "toggle" ? (
          <input dir="ltr" defaultValue={action.target} key={node.id + action.kind} onChange={(e) => /^[A-Za-z][\w-]{0,60}$/.test(e.target.value.trim()) && setAction({ ...action, target: e.target.value.trim() })} placeholder={t("advanced.targetAnchor")} aria-label={t("advanced.targetAnchor")} className={cn(control, "font-mono text-xs")} />
        ) : null}
        {action?.kind === "copy" ? <input defaultValue={action.text} key={node.id + "copy"} maxLength={500} onChange={(e) => e.target.value.trim() && setAction({ ...action, text: e.target.value })} aria-label={t("advanced.copyText")} className={control} /> : null}
      </Section>
      <Section title={t("advanced.css")} defaultOpen={!!node.css}>
        <CodeBox value={node.css ?? ""} max={DOC_LIMITS.nodeCss} help={t("advanced.cssHelp")} placeholder={"selector {\n  transition: transform .2s;\n}\nselector:hover {\n  transform: translateY(-2px);\n}"} onChange={(css) => onChange((n) => withOptional(n, "css", css || undefined))} env={env} />
      </Section>
    </div>
  );
}

/** A CSS field: locked until the Super Admin confirms; checked as typed (no markup, outside files or script). */
export function CodeBox({ value, onChange, env, help, max, placeholder, kind = "css" }: { value: string; onChange: (v: string) => void; env: FieldEnv; help: string; max: number; placeholder?: string; kind?: "css" | "script" }) {
  const t = useTranslations("BuilderEditor");
  const problem = kind === "css" && value ? checkCss(value) : null;
  if (!env.codeUnlocked) {
    return (
      <div className="space-y-2 rounded-lg bg-muted p-3 text-xs leading-6 text-muted-foreground">
        <p>{help}</p>
        {value ? (
          <pre className="max-h-32 overflow-auto rounded bg-background p-2 font-mono text-[11px]" dir="ltr">
            {value.slice(0, 600)}
          </pre>
        ) : null}
        <button type="button" onClick={env.askUnlockCode} className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-semibold text-foreground hover:bg-accent">
          <Icon d={PATHS.lock} className="size-3.5" />
          {t("unlockCode")}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] leading-5 text-muted-foreground">{help}</p>
      <textarea dir="ltr" spellCheck={false} rows={8} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-invalid={problem ? true : undefined} className={cn(area, "bg-brand-charcoal font-mono text-xs leading-5 text-brand-offwhite caret-brand-orange aria-invalid:border-destructive")} />
      <p role={problem ? "alert" : "status"} className={cn("text-[11px]", problem ? "text-destructive" : "text-muted-foreground")}>
        {problem ? t(`cssProblems.${problem}`) : `${value.length} / ${max}`}
      </p>
    </div>
  );
}

// Built-in parts: their own inner styles, wording and content forms (the earlier appearance editor) --------

function NativeContent({ legacy }: { legacy: LegacyEnv }) {
  const t = useTranslations("BuilderEditor");
  const content = legacy.lookKeys.flatMap((k) => legacy.content[k] ?? []);
  const entries = legacy.lookKeys.flatMap((k) => legacy.texts[k] ?? []);
  return (
    <div>
      <p className="border-b bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">{t("native.help")}</p>
      {content.length ? (
        <Section title={t("native.content")}>
          <p className="text-xs leading-5 text-muted-foreground">{t("native.contentHelp")}</p>
          <div className="space-y-6">{content}</div>
        </Section>
      ) : null}
      {legacy.lookKeys.includes("footer") ? <FooterColumns legacy={legacy} /> : null}
      <Section title={t("native.texts")} defaultOpen={!content.length}>
        <TextPanel
          entries={entries}
          text={legacy.look.text}
          onChange={(key, l, value) => legacy.onLookChange((d) => ({ ...d, text: { ...d.text, [key]: { ...(d.text[key] ?? {}), [l]: value } } }))}
        />
      </Section>
    </div>
  );
}

/** The footer's four columns, in the order the site shows them (start side first). Stored as their "order" style. */
const FOOTER_COLUMNS = ["brand", "quick", "reach", "trustBox"] as const;
type FooterColumn = (typeof FOOTER_COLUMNS)[number];

function FooterColumns({ legacy }: { legacy: LegacyEnv }) {
  const t = useTranslations("BuilderEditor.footerColumns");
  const ta = useTranslations("AdminAppearance.elements.footer");
  const elements = legacy.look.pages.footer?.elements ?? {};
  const orderOf = (k: FooterColumn, i: number) => elements[k]?.desktop?.order ?? i;
  const ordered = FOOTER_COLUMNS.map((k, i) => ({ k, i, o: orderOf(k, i) }))
    .sort((a, b) => a.o - b.o || a.i - b.i)
    .map((c) => c.k);
  const custom = FOOTER_COLUMNS.some((k) => elements[k]?.desktop?.order !== undefined);
  const write = (list: readonly FooterColumn[] | null) =>
    legacy.onLookChange((d) => {
      const page = d.pages.footer ?? {};
      const els = { ...(page.elements ?? {}) };
      for (const k of FOOTER_COLUMNS) {
        const desktop = { ...(els[k]?.desktop ?? {}) };
        if (list) desktop.order = list.indexOf(k) + 1;
        else delete desktop.order;
        const { desktop: _old, ...rest } = els[k] ?? {};
        const next = Object.keys(desktop).length ? { ...rest, desktop } : rest;
        if (Object.keys(next).length) els[k] = next;
        else delete els[k];
      }
      return { ...d, pages: { ...d.pages, footer: { ...page, elements: els } } };
    });
  const move = (from: number, to: number) => {
    const list = [...ordered];
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item!);
    write(list);
  };
  return (
    <Section title={t("title")}>
      <p className="text-xs leading-5 text-muted-foreground">{t("help")}</p>
      <ol className="space-y-1.5" data-testid="pb-footer-columns">
        {ordered.map((k, i) => (
          <li key={k} className="flex items-center gap-2 rounded-lg border bg-background px-2 py-1.5 text-sm">
            <span className="w-5 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{ta(k)}</span>
            <button type="button" className={iconButton} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t("up", { name: ta(k) })} title={t("up", { name: ta(k) })}>
              <Icon d={PATHS.up} className="size-4" />
            </button>
            <button type="button" className={iconButton} disabled={i === ordered.length - 1} onClick={() => move(i, i + 1)} aria-label={t("down", { name: ta(k) })} title={t("down", { name: ta(k) })}>
              <Icon d={PATHS.up} className="size-4 rotate-180" />
            </button>
          </li>
        ))}
      </ol>
      {custom ? (
        <button type="button" onClick={() => write(null)} className="text-xs font-semibold text-brand-orange-strong hover:underline">
          {t("reset")}
        </button>
      ) : null}
    </Section>
  );
}

function NativeStyles({ legacy, device }: { legacy: LegacyEnv; device: Device }) {
  const t = useTranslations("BuilderEditor");
  const ta = useTranslations("AdminAppearance");
  const parts = legacy.lookKeys.flatMap((page) => (pageDef(page).elements as readonly LookElement[]).map((e) => ({ page, el: e })));
  const [chosen, setChosen] = useState<string | null>(null);
  const current = parts.find((p) => `${p.page}:${p.el.key}` === chosen) ?? null;
  const label = (page: LookPageKey, key: string) => (ta.has(`elements.${page}.${key}`) ? ta(`elements.${page}.${key}`) : key);
  if (!parts.length) return null;
  return (
    <Section title={t("native.parts")}>
      <p className="text-xs leading-5 text-muted-foreground">{t("native.partsHelp")}</p>
      <select value={chosen ?? ""} onChange={(e) => setChosen(e.target.value || null)} className={control} aria-label={t("native.parts")}>
        <option value="">{t("native.choosePart")}</option>
        {parts.map((p) => {
          const has = Object.values(legacy.look.pages[p.page]?.elements?.[p.el.key] ?? {}).some((s) => s && Object.keys(s).length > 0);
          return (
            <option key={`${p.page}:${p.el.key}`} value={`${p.page}:${p.el.key}`}>
              {label(p.page, p.el.key)}
              {has ? " •" : ""}
            </option>
          );
        })}
      </select>
      {current ? (
        <StyleControls
          values={legacy.look.pages[current.page]?.elements?.[current.el.key] ?? {}}
          device={device}
          movable={Boolean(current.el.movable)}
          onChange={(next) =>
            legacy.onLookChange((d) => {
              const pageLook = d.pages[current.page] ?? {};
              const el = { ...(pageLook.elements?.[current.el.key] ?? {}), [device]: next };
              return { ...d, pages: { ...d.pages, [current.page]: { ...pageLook, elements: { ...(pageLook.elements ?? {}), [current.el.key]: el } } } };
            })
          }
        />
      ) : null}
    </Section>
  );
}

// Page settings (nothing selected) ------------------------------------------------------------------

export function PageInspector({ settings, onChange, region, env, legacyCss }: { settings: PageSettings; onChange: (s: PageSettings) => void; region: boolean; env: FieldEnv; legacyCss: { value: string; onChange: (v: string) => void } | null }) {
  const t = useTranslations("BuilderEditor");
  const set = <K extends keyof PageSettings>(k: K, v: PageSettings[K] | undefined) => {
    const next = { ...settings };
    if (v === undefined || v === "" || (typeof v === "object" && v && !Object.keys(v).length)) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const locales = { fa: t("locales.fa"), en: t("locales.en") };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="pb-page-settings">
      <p className="border-b px-3 py-2.5 text-sm font-bold">{t("pageSettings.title")}</p>
      {!region ? (
        <Section title={t("pageSettings.layout")}>
          <Segmented label={t("pageSettings.header")} value={settings.header ?? "show"} onChange={(v) => set("header", v === "show" ? undefined : v)} options={[{ value: "show", label: t("pageSettings.showHeader") }, { value: "hide", label: t("pageSettings.hideHeader") }]} />
          <Segmented label={t("pageSettings.footer")} value={settings.footer ?? "show"} onChange={(v) => set("footer", v === "show" ? undefined : v)} options={[{ value: "show", label: t("pageSettings.showFooter") }, { value: "hide", label: t("pageSettings.hideFooter") }]} />
        </Section>
      ) : null}
      {!region ? (
        <Section title={t("pageSettings.seo")}>
          <label className="block text-[13px] font-medium">{t("pageSettings.seoTitle")}</label>
          <LocaleInputs value={settings.seoTitle} onChange={(v) => set("seoTitle", v)} labels={locales} max={500} />
          <label className="block text-[13px] font-medium">{t("pageSettings.seoDescription")}</label>
          <LocaleInputs value={settings.seoDescription} onChange={(v) => set("seoDescription", v)} labels={locales} max={500} multiline />
          <Toggle checked={!!settings.noindex} onChange={(v) => set("noindex", v || undefined)} label={t("pageSettings.noindex")} />
          <p className="text-[11px] leading-5 text-muted-foreground">{t("pageSettings.seoHelp")}</p>
        </Section>
      ) : null}
      <Section title={t("pageSettings.css")} defaultOpen={!!settings.css}>
        <CodeBox value={settings.css ?? ""} max={DOC_LIMITS.css} help={t("pageSettings.cssHelp")} onChange={(css) => set("css", css)} env={env} />
      </Section>
      {legacyCss ? (
        <Section title={t("pageSettings.legacyCss")} defaultOpen={!!legacyCss.value}>
          <CodeBox value={legacyCss.value} max={20_000} help={t("pageSettings.legacyCssHelp")} onChange={legacyCss.onChange} env={env} />
        </Section>
      ) : null}
    </div>
  );
}
