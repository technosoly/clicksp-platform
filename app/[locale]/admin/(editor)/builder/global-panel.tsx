"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { GLOBAL_CODE_LIMIT, type GlobalSettings, type LookDocument, type Menu } from "@/modules/appearance/domain/document";
import { FONT_KEYS, TOKEN_DEFAULTS, TOKENS } from "@/modules/appearance/domain/registry";
import { newId } from "@/modules/pagebuilder/domain/tree";
import { cn } from "@/lib/utils/cn";
import type { FieldEnv } from "./fields";
import { CodeBox } from "./inspector";
import { control, Icon, iconButton, PATHS, Row, Section } from "./ui";

/**
 * Site-wide settings (the appearance document, published with the page):
 * theme colours, fonts, widths and spacing, buttons, menus, the header and
 * footer, site-wide CSS and the isolated custom code.
 */

const WEIGHTS = [300, 400, 500, 600, 700, 800, 900] as const;

export function GlobalPanel({ look, onChange, env, onOpenRegion, content }: { look: LookDocument; onChange: (fn: (d: LookDocument) => LookDocument) => void; env: FieldEnv; onOpenRegion: (region: "header" | "footer") => void; content: ReactNode[] }) {
  const t = useTranslations("BuilderEditor.global");
  const ta = useTranslations("AdminAppearance.colors");
  const g = look.global ?? {};
  const setGlobal = (fn: (g: GlobalSettings) => GlobalSettings) =>
    onChange((d) => {
      const next = fn(d.global ?? {});
      const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && !(typeof v === "object" && !Array.isArray(v) && v && !Object.keys(v).length) && !(Array.isArray(v) && !v.length) && v !== "")) as GlobalSettings;
      const out = { ...d };
      if (Object.keys(clean).length) out.global = clean;
      else delete out.global;
      return out;
    });
  const token = (k: (typeof TOKENS)[number] | "baseSize" | "radius", v: string | number | undefined) =>
    onChange((d) => {
      const tokens = { ...d.tokens } as Record<string, string | number | undefined>;
      if (v === undefined || v === "") delete tokens[k];
      else tokens[k] = v;
      return { ...d, tokens: tokens as LookDocument["tokens"] };
    });
  const num = (label: string, value: number | undefined, min: number, max: number, set: (v: number | undefined) => void, placeholder?: string) => (
    <Row label={label} set={value !== undefined} onReset={() => set(undefined)} resetLabel={t("reset")}>
      <input
        type="number"
        dir="ltr"
        min={min}
        max={max}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          if (e.target.value === "") return set(undefined);
          const n = Math.round(Number(e.target.value));
          if (Number.isFinite(n)) set(Math.min(max, Math.max(min, n)));
        }}
        className={cn(control, "tabular-nums")}
      />
    </Row>
  );
  const hex = (label: string, value: string | undefined, set: (v: string | undefined) => void, fallback: string) => (
    <Row label={label} set={!!value} onReset={() => set(undefined)} resetLabel={t("reset")}>
      <div className="flex items-center gap-1.5">
        <input type="color" value={value ?? fallback} onChange={(e) => set(e.target.value)} aria-label={label} className="h-9 w-12 cursor-pointer rounded-lg border border-input bg-background p-1" />
        <span dir="ltr" className="font-mono text-xs text-muted-foreground">
          {value ?? fallback}
        </span>
      </div>
    </Row>
  );
  const b = g.buttons ?? {};
  const setButton = <K extends keyof NonNullable<GlobalSettings["buttons"]>>(k: K, v: NonNullable<GlobalSettings["buttons"]>[K] | undefined) =>
    setGlobal((x) => {
      const buttons = { ...(x.buttons ?? {}) };
      if (v === undefined) delete buttons[k];
      else buttons[k] = v;
      return { ...x, buttons };
    });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="pb-global">
      <p className="border-b bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">{t("help")}</p>
      <Section title={t("headerFooter")}>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onOpenRegion("header")} className="h-9 rounded-lg border text-sm font-medium hover:bg-accent" data-testid="pb-open-header">
            {t("editHeader")}
          </button>
          <button type="button" onClick={() => onOpenRegion("footer")} className="h-9 rounded-lg border text-sm font-medium hover:bg-accent" data-testid="pb-open-footer">
            {t("editFooter")}
          </button>
        </div>
        {content.length ? <div className="space-y-6 pt-2">{content}</div> : null}
      </Section>
      <Section title={t("colors")} defaultOpen={false}>
        {TOKENS.map((k) => hex(ta(`tokens.${k}`), look.tokens[k], (v) => token(k, v), TOKEN_DEFAULTS[k]))}
        {num(ta("baseSize"), look.tokens.baseSize, 12, 22, (v) => token("baseSize", v), "16")}
        {num(ta("radius"), look.tokens.radius, 0, 32, (v) => token("radius", v), "10")}
      </Section>
      <Section title={t("fonts")} defaultOpen={false}>
        {(["body", "heading"] as const).map((k) => (
          <Row key={k} label={t(`font.${k}`)} set={!!g.fonts?.[k]} onReset={() => setGlobal((x) => ({ ...x, fonts: { ...(x.fonts ?? {}), [k]: undefined } }))} resetLabel={t("reset")}>
            <select
              value={g.fonts?.[k] ?? ""}
              onChange={(e) => setGlobal((x) => ({ ...x, fonts: Object.fromEntries(Object.entries({ ...(x.fonts ?? {}), [k]: e.target.value || undefined }).filter(([, v]) => v)) }))}
              className={control}
            >
              <option value="">{t("default")}</option>
              {FONT_KEYS.map((f) => (
                <option key={f} value={f}>
                  {t(`fontNames.${f}`)}
                </option>
              ))}
            </select>
          </Row>
        ))}
      </Section>
      <Section title={t("layout")} defaultOpen={false}>
        {num(t("container"), g.container, 640, 1920, (v) => setGlobal((x) => ({ ...x, container: v })), "1152")}
        {num(t("sectionGap"), g.sectionGap, 0, 200, (v) => setGlobal((x) => ({ ...x, sectionGap: v })))}
        {num(t("elementGap"), g.elementGap, 0, 120, (v) => setGlobal((x) => ({ ...x, elementGap: v })))}
        <p className="text-[11px] leading-5 text-muted-foreground">{t("layoutHelp")}</p>
      </Section>
      <Section title={t("buttons")} defaultOpen={false}>
        {hex(t("button.background"), b.background, (v) => setButton("background", v), TOKEN_DEFAULTS["brand-orange-strong"])}
        {hex(t("button.color"), b.color, (v) => setButton("color", v), "#ffffff")}
        {hex(t("button.hoverBackground"), b.hoverBackground, (v) => setButton("hoverBackground", v), TOKEN_DEFAULTS["brand-charcoal"])}
        {hex(t("button.hoverColor"), b.hoverColor, (v) => setButton("hoverColor", v), "#ffffff")}
        {num(t("button.radius"), b.radius, 0, 60, (v) => setButton("radius", v))}
        {num(t("button.paddingBlock"), b.paddingBlock, 0, 60, (v) => setButton("paddingBlock", v))}
        {num(t("button.paddingInline"), b.paddingInline, 0, 120, (v) => setButton("paddingInline", v))}
        {num(t("button.fontSize"), b.fontSize, 10, 40, (v) => setButton("fontSize", v))}
        <Row label={t("button.fontWeight")} set={b.fontWeight !== undefined} onReset={() => setButton("fontWeight", undefined)} resetLabel={t("reset")}>
          <select value={b.fontWeight ?? ""} onChange={(e) => setButton("fontWeight", e.target.value ? Number(e.target.value) : undefined)} className={control}>
            <option value="">{t("default")}</option>
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </Row>
      </Section>
      <Section title={t("menus")} defaultOpen={false}>
        <MenusEditor menus={g.menus ?? []} onChange={(menus) => setGlobal((x) => ({ ...x, menus }))} />
      </Section>
      <Section title={t("css")} defaultOpen={false}>
        <CodeBox
          value={look.pages.site?.css ?? ""}
          max={20_000}
          help={t("cssHelp")}
          env={env}
          onChange={(css) => onChange((d) => ({ ...d, pages: { ...d.pages, site: { ...(d.pages.site ?? {}), css: css || undefined } } }))}
        />
      </Section>
      <Section title={t("code")} defaultOpen={false}>
        <CodeBox kind="script" value={g.code ?? ""} max={GLOBAL_CODE_LIMIT} help={t("codeHelp")} env={env} onChange={(code) => setGlobal((x) => ({ ...x, code: code || undefined }))} />
      </Section>
    </div>
  );
}

type Item = Menu["items"][number];

function MenusEditor({ menus, onChange }: { menus: Menu[]; onChange: (m: Menu[]) => void }) {
  const t = useTranslations("BuilderEditor.global");
  const [open, setOpen] = useState<string | null>(menus[0]?.id ?? null);
  const setMenu = (id: string, fn: (m: Menu) => Menu) => onChange(menus.map((m) => (m.id === id ? fn(m) : m)));
  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-5 text-muted-foreground">{t("menusHelp")}</p>
      {menus.map((m) => (
        <div key={m.id} className="rounded-lg border">
          <div className="flex items-center gap-1 px-1">
            <button type="button" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id} className="flex min-h-9 flex-1 items-center gap-1.5 px-1.5 text-start text-sm font-medium">
              <Icon d={PATHS.chevron} className={cn("size-3.5 transition-transform", open === m.id && "rotate-180")} />
              {m.name}
            </button>
            <button type="button" className={cn(iconButton, "hover:text-destructive")} title={t("removeMenu")} aria-label={t("removeMenu")} onClick={() => onChange(menus.filter((x) => x.id !== m.id))}>
              <Icon d={PATHS.trash} />
            </button>
          </div>
          {open === m.id ? (
            <div className="space-y-2 border-t p-2.5">
              <input value={m.name} maxLength={80} onChange={(e) => setMenu(m.id, (x) => ({ ...x, name: e.target.value || x.name }))} aria-label={t("menuName")} className={control} />
              <ItemsEditor items={m.items} depth={0} onChange={(items) => setMenu(m.id, (x) => ({ ...x, items }))} />
            </div>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        disabled={menus.length >= 20}
        onClick={() => {
          const id = newId().slice(0, 12);
          onChange([...menus, { id, name: t("newMenu", { n: menus.length + 1 }), items: [] }]);
          setOpen(id);
        }}
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm font-medium hover:bg-accent"
        data-testid="pb-menu-add"
      >
        <Icon d={PATHS.plus} />
        {t("addMenu")}
      </button>
    </div>
  );
}

function ItemsEditor({ items, depth, onChange }: { items: Item[]; depth: number; onChange: (items: Item[]) => void }) {
  const t = useTranslations("BuilderEditor.global");
  const set = (i: number, fn: (x: Item) => Item) => onChange(items.map((x, k) => (k === i ? fn(x) : x)));
  const valid = (h: string) => /^(#[A-Za-z][\w-]*|\/(?!\/)\S*|https?:\/\/\S+|mailto:\S+|tel:[+\d\s-]+)$/i.test(h);
  return (
    <div className={cn("space-y-1.5", depth && "border-s-2 ps-2")}>
      {items.map((item, i) => (
        <div key={i} className="space-y-1 rounded-md bg-muted/60 p-1.5">
          <div className="flex gap-1">
            <input value={item.label.fa ?? ""} dir="rtl" maxLength={120} placeholder={t("labelFa")} aria-label={t("labelFa")} onChange={(e) => set(i, (x) => ({ ...x, label: { ...x.label, fa: e.target.value } }))} className={cn(control, "h-8 text-xs")} />
            <input value={item.label.en ?? ""} dir="ltr" maxLength={120} placeholder={t("labelEn")} aria-label={t("labelEn")} onChange={(e) => set(i, (x) => ({ ...x, label: { ...x.label, en: e.target.value } }))} className={cn(control, "h-8 text-xs")} />
          </div>
          <div className="flex items-center gap-1">
            <input
              defaultValue={item.href}
              dir="ltr"
              placeholder="/shop"
              aria-label={t("href")}
              onChange={(e) => valid(e.target.value.trim()) && set(i, (x) => ({ ...x, href: e.target.value.trim() }))}
              className={cn(control, "h-8 font-mono text-xs")}
            />
            <label className="flex shrink-0 items-center gap-1 text-[11px]" title={t("newTab")}>
              <input type="checkbox" checked={!!item.newTab} onChange={(e) => set(i, (x) => ({ ...x, newTab: e.target.checked || undefined }))} />↗
            </label>
            <button type="button" disabled={i === 0} className={cn(iconButton, "size-7")} title={t("moveUp")} aria-label={t("moveUp")} onClick={() => onChange(items.map((x, k) => (k === i - 1 ? item : k === i ? items[i - 1]! : x)))}>
              <Icon d={PATHS.up} className="size-3.5" />
            </button>
            <button type="button" className={cn(iconButton, "size-7 hover:text-destructive")} title={t("removeItem")} aria-label={t("removeItem")} onClick={() => onChange(items.filter((_, k) => k !== i))}>
              <Icon d={PATHS.trash} className="size-3.5" />
            </button>
          </div>
          {depth === 0 ? <ItemsEditor items={(item.children ?? []) as Item[]} depth={1} onChange={(children) =>
                set(i, (x) => {
                  const next: Item = { ...x, children };
                  if (!children.length) delete next.children;
                  return next;
                })
              } /> : null}
        </div>
      ))}
      <button
        type="button"
        disabled={items.length >= (depth ? 30 : 40)}
        onClick={() => onChange([...items, { label: { fa: t("newItem") }, href: "/" }])}
        className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-brand-orange-strong hover:bg-accent"
      >
        <Icon d={PATHS.plus} className="size-3.5" />
        {depth ? t("addChild") : t("addItem")}
      </button>
    </div>
  );
}
