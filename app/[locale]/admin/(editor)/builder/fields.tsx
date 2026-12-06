"use client";

/* eslint-disable @next/next/no-img-element -- previews of uploaded pictures */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { IconSvg } from "@/components/builder/render/nodes";
import { builderPickOptionsAction, uploadBuilderMediaAction, type PickOption } from "@/modules/pagebuilder/api/builder-actions";
import type { Menu } from "@/modules/appearance/domain/document";
import type { FieldDef, Img, Link } from "@/modules/pagebuilder/domain/elements";
import { HTML_LIMIT } from "@/modules/pagebuilder/domain/html";
import { ICON_KEYS, type IconKey } from "@/modules/pagebuilder/domain/icons";
import type { RichText } from "@/modules/pagebuilder/domain/rich-text";
import { cn } from "@/lib/utils/cn";
import { RichEditor } from "./rich-editor";
import { area, control, Icon, LocaleInputs, PATHS, Toggle } from "./ui";

/** The content settings of an element, drawn from its registry field list (domain/elements.ts). */

export type FieldEnv = {
  locale: "fa" | "en";
  menus: readonly Menu[];
  codeUnlocked: boolean;
  askUnlockCode: () => void;
  notify: (text: string) => void;
};

type Props = Record<string, unknown>;

/** The label of a field or option, or the key itself when the messages have none. */
function useLabels() {
  const t = useTranslations("BuilderEditor");
  return {
    t,
    field: (key: string) => (t.has(`fields.${key}`) ? t(`fields.${key}`) : key),
    option: (key: string, value: string | number) => (t.has(`options.${key}.${value}`) ? t(`options.${key}.${value}`) : t.has(`options.common.${value}`) ? t(`options.common.${value}`) : String(value)),
  };
}

export function ContentFields({ fields, props, onChange, env }: { fields: readonly FieldDef[]; props: Props; onChange: (next: Props) => void; env: FieldEnv }) {
  const shown = fields.filter((f) => !f.when || f.when.is.includes(props[f.when.key]));
  const { t } = useLabels();
  if (!shown.length) return <p className="text-sm text-muted-foreground">{t("noContent")}</p>;
  return (
    <div className="space-y-4">
      {shown.map((f) => (
        <FieldControl key={f.key} def={f} value={props[f.key]} onChange={(v) => onChange(setProp(props, f.key, v))} env={env} />
      ))}
    </div>
  );
}

function setProp(props: Props, key: string, value: unknown): Props {
  const next = { ...props };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function FieldControl({ def, value, onChange, env }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void; env: FieldEnv }) {
  const { t, field, option } = useLabels();
  const id = useId();
  const label = field(def.key);
  const locales = { fa: t("locales.fa"), en: t("locales.en") };
  const wrap = (body: React.ReactNode, htmlFor?: string) => (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium">
        {label}
      </label>
      {body}
    </div>
  );

  switch (def.kind) {
    case "text":
    case "textarea":
      return wrap(<LocaleInputs value={value as { fa?: string; en?: string }} onChange={onChange} multiline={def.kind === "textarea"} max={def.kind === "textarea" ? 5000 : 500} labels={locales} />);
    case "rich": {
      const v = (value ?? {}) as { fa?: RichText; en?: RichText };
      const richLabels = {
        apply: t("apply"),
        bold: t("rich.bold"),
        italic: t("rich.italic"),
        underline: t("rich.underline"),
        link: t("rich.link"),
        linkPrompt: t("rich.linkPrompt"),
        paragraph: t("rich.paragraph"),
        h2: t("rich.h2"),
        h3: t("rich.h3"),
        quote: t("rich.quote"),
        ul: t("rich.ul"),
        ol: t("rich.ol"),
      };
      return wrap(
        <div className="space-y-2">
          {(["fa", "en"] as const).map((l) => (
            <div key={l} className="space-y-1">
              <span className="text-[11px] text-muted-foreground">{locales[l]}</span>
              <RichEditor value={v[l] ?? []} dir={l === "fa" ? "rtl" : "ltr"} labels={richLabels} label={`${label} (${locales[l]})`} onChange={(blocks) => onChange({ ...v, [l]: blocks })} />
            </div>
          ))}
        </div>,
      );
    }
    case "number":
      return wrap(
        <input
          id={id}
          type="number"
          dir="ltr"
          min={def.min}
          max={def.max}
          step={def.max !== undefined && def.max <= 10 ? 0.1 : 1}
          value={typeof value === "number" ? value : ""}
          onChange={(e) => {
            if (e.target.value === "") return;
            const n = Number(e.target.value);
            if (!Number.isFinite(n)) return;
            onChange(Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, def.max !== undefined && def.max <= 10 ? n : Math.round(n))));
          }}
          className={cn(control, "tabular-nums")}
        />,
        id,
      );
    case "select":
      return wrap(
        <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={control}>
          {(def.options ?? []).map((o) => (
            <option key={String(o)} value={String(o)}>
              {option(def.key, o)}
            </option>
          ))}
        </select>,
        id,
      );
    case "toggle":
      return <Toggle checked={!!value} onChange={onChange} label={label} />;
    case "color":
      return wrap(<ColorInput value={value as string | undefined} onChange={onChange} clearLabel={t("clear")} />);
    case "image":
      return wrap(<MediaInput kind="image" value={value as Img | undefined} onChange={onChange} env={env} />);
    case "video":
      return wrap(<MediaInput kind="video" value={value ? { src: value as string } : undefined} onChange={(v) => onChange((v as Img | undefined)?.src)} env={env} />);
    case "link":
      return wrap(<LinkInput value={value as Link | undefined} onChange={onChange} />);
    case "icon":
      return wrap(<IconPicker value={value as IconKey | undefined} onChange={onChange} optional={def.key === "icon"} />);
    case "datetime":
      return wrap(<DateTimeInput id={id} value={String(value ?? "")} onChange={onChange} />, id);
    case "menu":
      return wrap(
        env.menus.length ? (
          <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={control}>
            <option value="">{t("chooseMenu")}</option>
            {env.menus.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="rounded-lg bg-muted p-2.5 text-xs leading-6 text-muted-foreground">{t("noMenus")}</p>
        ),
        id,
      );
    case "code":
    case "html":
      return wrap(<CodeInput id={id} value={String(value ?? "")} onChange={onChange} env={env} kind={def.kind} />, id);
    case "product":
    case "category":
      return wrap(<PickInput kind={def.kind} value={value as string | undefined} onChange={onChange} env={env} />);
    case "products":
      return wrap(<ProductsInput value={(value as string[] | undefined) ?? []} onChange={onChange} env={env} />);
    case "list":
      return wrap(<ListInput def={def} value={(value as Props[] | undefined) ?? []} onChange={onChange} env={env} />);
    default:
      return null;
  }
}

export function ColorInput({ value, onChange, clearLabel, placeholder }: { value: string | undefined; onChange: (v: string | undefined) => void; clearLabel: string; placeholder?: string }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  const [text, setText] = useState(value ?? "");
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value ?? "");
  }
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} aria-label={placeholder ?? clearLabel} className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-1" />
      <input
        dir="ltr"
        value={text}
        placeholder={placeholder ?? "#c65a19"}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim();
          if (!v) onChange(undefined);
          else if (/^(#[0-9a-f]{3,8}|transparent|currentColor|var\(--[a-z0-9-]+\))$/i.test(v)) onChange(v);
        }}
        className={cn(control, "font-mono text-xs")}
      />
      <button type="button" onClick={() => onChange(undefined)} disabled={!value} title={clearLabel} aria-label={clearLabel} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-30">
        <Icon d={PATHS.close} className="size-3.5" />
      </button>
    </div>
  );
}

function MediaInput({ kind, value, onChange, env }: { kind: "image" | "video"; value: Img | undefined; onChange: (v: Img | undefined) => void; env: FieldEnv }) {
  const { t } = useLabels();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState(value?.src ?? "");
  const [prev, setPrev] = useState(value?.src);
  if (prev !== value?.src) {
    setPrev(value?.src);
    setPath(value?.src ?? "");
  }
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", kind);
      const r = await uploadBuilderMediaAction(env.locale, form);
      if (r.ok) onChange({ src: r.src, ...(r.w ? { w: r.w } : {}), ...(r.h ? { h: r.h } : {}) });
      else env.notify(t.has(`uploadErrors.${r.error}`) ? t(`uploadErrors.${r.error}`) : t("uploadErrors.unexpected"));
    } catch {
      env.notify(t("uploadErrors.unexpected"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="space-y-2">
      {value?.src ? (
        kind === "image" ? (
          <img src={value.src} alt="" className="max-h-36 w-full rounded-lg border bg-muted object-contain" />
        ) : (
          <video src={value.src} className="max-h-36 w-full rounded-lg border bg-muted" muted controls preload="metadata" />
        )
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-accent disabled:opacity-60">
          {busy ? t("uploading") : value?.src ? t("replace") : t("upload")}
        </button>
        {value?.src ? (
          <button type="button" onClick={() => onChange(undefined)} className="inline-flex h-9 items-center rounded-lg px-3 text-sm text-destructive hover:bg-destructive/10">
            {t("remove")}
          </button>
        ) : null}
      </div>
      <input ref={input} type="file" hidden accept={kind === "image" ? "image/jpeg,image/png,image/webp,image/avif" : "video/mp4,video/webm"} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      <input
        dir="ltr"
        value={path}
        placeholder="/media/..."
        aria-label={t("mediaPath")}
        onChange={(e) => {
          setPath(e.target.value);
          const v = e.target.value.trim();
          if (!v) onChange(undefined);
          else if (/^\/(?!\/)[A-Za-z0-9._~\-/%]*$/.test(v) && !v.includes("..")) onChange({ src: v });
        }}
        className={cn(control, "font-mono text-xs")}
      />
    </div>
  );
}

function LinkInput({ value, onChange }: { value: Link | undefined; onChange: (v: Link | undefined) => void }) {
  const { t } = useLabels();
  const [href, setHref] = useState(value?.href ?? "");
  const [prev, setPrev] = useState(value?.href);
  if (prev !== value?.href) {
    setPrev(value?.href);
    setHref(value?.href ?? "");
  }
  const valid = (h: string) => /^(#[A-Za-z][\w-]*|\/(?!\/)\S*|https?:\/\/\S+|mailto:\S+|tel:[+\d\s-]+)$/i.test(h);
  return (
    <div className="space-y-1.5">
      <input
        dir="ltr"
        value={href}
        placeholder={t("linkPlaceholder")}
        aria-label={t("fields.link")}
        onChange={(e) => {
          setHref(e.target.value);
          const h = e.target.value.trim();
          if (!h) onChange(undefined);
          else if (valid(h) && h.length <= 500) onChange({ ...(value ?? {}), href: h });
        }}
        className={cn(control, "font-mono text-xs", href && !valid(href.trim()) && "border-destructive")}
      />
      {value ? (
        <div className="grid grid-cols-2 gap-2">
          <Toggle checked={!!value.newTab} onChange={(v) => onChange({ ...value, newTab: v || undefined })} label={t("newTab")} />
          <Toggle checked={!!value.nofollow} onChange={(v) => onChange({ ...value, nofollow: v || undefined })} label={t("nofollow")} />
        </div>
      ) : null}
    </div>
  );
}

function IconPicker({ value, onChange, optional }: { value: IconKey | undefined; onChange: (v: IconKey | undefined) => void; optional: boolean }) {
  const { t } = useLabels();
  return (
    <div className="grid grid-cols-8 gap-1">
      {optional ? (
        <button type="button" onClick={() => onChange(undefined)} aria-pressed={!value} title={t("noIcon")} aria-label={t("noIcon")} className={cn("grid aspect-square place-items-center rounded-md border text-muted-foreground", !value ? "border-brand-orange-strong bg-brand-orange/10" : "hover:bg-accent")}>
          <Icon d={PATHS.close} className="size-3.5" />
        </button>
      ) : null}
      {ICON_KEYS.map((k) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k} title={k} aria-label={k} className={cn("grid aspect-square place-items-center rounded-md border", value === k ? "border-brand-orange-strong bg-brand-orange/10" : "hover:bg-accent")}>
          <IconSvg icon={k} className="size-4" />
        </button>
      ))}
    </div>
  );
}

/** A date and time in the editor's own time zone, stored as an ISO time with its offset. */
function DateTimeInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const local = (() => {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();
  return (
    <input
      id={id}
      type="datetime-local"
      dir="ltr"
      value={local}
      onChange={(e) => {
        if (!e.target.value) return onChange("");
        const d = new Date(e.target.value);
        if (!Number.isNaN(d.getTime())) onChange(d.toISOString().replace(/\.\d{3}Z$/, "Z"));
      }}
      className={control}
    />
  );
}

function CodeInput({ id, value, onChange, env, kind }: { id: string; value: string; onChange: (v: string) => void; env: FieldEnv; kind: "code" | "html" }) {
  const { t } = useLabels();
  if (!env.codeUnlocked) {
    return (
      <div className="space-y-2 rounded-lg bg-muted p-3 text-xs leading-6 text-muted-foreground">
        <p>{t(kind === "code" ? "codeHelp" : "htmlHelp")}</p>
        {value ? <pre className="max-h-32 overflow-auto rounded bg-background p-2 font-mono text-[11px]" dir="ltr">{value.slice(0, 600)}</pre> : null}
        <button type="button" onClick={env.askUnlockCode} className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-semibold text-foreground hover:bg-accent">
          <Icon d={PATHS.lock} className="size-3.5" />
          {t("unlockCode")}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <p className="text-[11px] leading-5 text-muted-foreground">{t(kind === "code" ? "codeHelp" : "htmlHelp")}</p>
      <textarea id={id} dir="ltr" spellCheck={false} rows={10} maxLength={HTML_LIMIT} value={value} onChange={(e) => onChange(e.target.value)} className={cn(area, "font-mono text-xs leading-5")} />
    </div>
  );
}

function usePickOptions(kind: "product" | "category", query: string, locale: "fa" | "en") {
  const [options, setOptions] = useState<PickOption[]>([]);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      void builderPickOptionsAction(locale, kind, query)
        .then((o) => live && setOptions(o))
        .catch(() => live && setOptions([]));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [kind, query, locale]);
  return options;
}

function PickInput({ kind, value, onChange, env }: { kind: "product" | "category"; value: string | undefined; onChange: (v: string | undefined) => void; env: FieldEnv }) {
  const { t } = useLabels();
  const [query, setQuery] = useState("");
  const options = usePickOptions(kind, query, env.locale);
  return (
    <div className="space-y-1.5">
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs">
          <span dir="ltr" className="truncate font-mono">
            {value}
          </span>
          <button type="button" onClick={() => onChange(undefined)} className="shrink-0 text-destructive">
            {t("remove")}
          </button>
        </div>
      ) : kind === "product" ? (
        <p className="text-[11px] leading-5 text-muted-foreground">{t("productAuto")}</p>
      ) : null}
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t(kind === "product" ? "findProduct" : "findCategory")} aria-label={t(kind === "product" ? "findProduct" : "findCategory")} className={control} />
      {options.length ? (
        <ul className="max-h-44 overflow-y-auto rounded-lg border">
          {options.map((o) => (
            <li key={o.value}>
              <button type="button" onClick={() => onChange(o.value)} className={cn("block w-full px-2.5 py-1.5 text-start text-xs hover:bg-accent", o.value === value && "bg-accent font-semibold")}>
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ProductsInput({ value, onChange, env }: { value: string[]; onChange: (v: string[]) => void; env: FieldEnv }) {
  const { t } = useLabels();
  const [query, setQuery] = useState("");
  const options = usePickOptions("product", query, env.locale);
  return (
    <div className="space-y-1.5">
      {value.length ? (
        <ol className="space-y-1">
          {value.map((slug, i) => (
            <li key={slug} className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1 text-xs">
              <span dir="ltr" className="min-w-0 flex-1 truncate font-mono">
                {slug}
              </span>
              <button type="button" disabled={i === 0} onClick={() => onChange(value.map((s, k) => (k === i - 1 ? slug : k === i ? value[i - 1]! : s)))} className="inline-flex size-6 items-center justify-center rounded hover:bg-background disabled:opacity-30" aria-label={t("moveUp")} title={t("moveUp")}>
                <Icon d={PATHS.up} className="size-3" />
              </button>
              <button type="button" onClick={() => onChange(value.filter((s) => s !== slug))} className="inline-flex size-6 items-center justify-center rounded text-destructive hover:bg-background" aria-label={t("remove")} title={t("remove")}>
                <Icon d={PATHS.close} className="size-3" />
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("findProduct")} aria-label={t("findProduct")} className={control} />
      {options.length ? (
        <ul className="max-h-44 overflow-y-auto rounded-lg border">
          {options
            .filter((o) => !value.includes(o.value))
            .map((o) => (
              <li key={o.value}>
                <button type="button" disabled={value.length >= 48} onClick={() => onChange([...value, o.value])} className="block w-full px-2.5 py-1.5 text-start text-xs hover:bg-accent">
                  {o.label}
                </button>
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

function ListInput({ def, value, onChange, env }: { def: FieldDef; value: Props[]; onChange: (v: Props[]) => void; env: FieldEnv }) {
  const { t } = useLabels();
  const [open, setOpen] = useState<number | null>(value.length ? 0 : null);
  const title = (item: Props, i: number) => {
    for (const k of ["title", "name", "alt", "caption", "quote"]) {
      const v = item[k] as { fa?: string; en?: string } | undefined;
      const s = v?.[env.locale] || v?.fa || v?.en;
      if (s) return s;
    }
    return t("item", { n: i + 1 });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    onChange(next);
    setOpen(to);
  };
  return (
    <div className="space-y-1.5">
      {value.map((item, i) => (
        <div key={i} className="rounded-lg border">
          <div className="flex items-center gap-0.5 px-1">
            <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 px-1.5 text-start text-xs font-medium">
              <Icon d={PATHS.chevron} className={cn("size-3.5 transition-transform", open === i && "rotate-180")} />
              <span className="truncate">{title(item, i)}</span>
            </button>
            <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)} className="inline-flex size-7 items-center justify-center rounded hover:bg-accent disabled:opacity-30" aria-label={t("moveUp")} title={t("moveUp")}>
              <Icon d={PATHS.up} className="size-3.5" />
            </button>
            <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} className="inline-flex size-7 items-center justify-center rounded text-destructive hover:bg-destructive/10" aria-label={t("remove")} title={t("remove")}>
              <Icon d={PATHS.trash} className="size-3.5" />
            </button>
          </div>
          {open === i ? (
            <div className="border-t p-2.5">
              <ContentFields fields={def.item ?? []} props={item} env={env} onChange={(next) => onChange(value.map((v, k) => (k === i ? next : v)))} />
            </div>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          onChange([...value, def.newItem?.() ?? {}]);
          setOpen(value.length);
        }}
        disabled={value.length >= 100}
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm font-medium hover:bg-accent"
      >
        <Icon d={PATHS.plus} className="size-4" />
        {t("addItem")}
      </button>
    </div>
  );
}
