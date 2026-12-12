"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { RichText } from "@/components/rich-text";
import { DOT, STAR, TEXT_SIZES, type TextSize } from "@/lib/rich-text";
import { DESCRIPTION_EMOJIS } from "@/lib/rich-text/emoji";
import { cn } from "@/lib/utils/cn";

/**
 * A product description box with a small toolbar: text size (in the site's
 * font), dot and star points, and emojis. It writes the text markup of
 * src/lib/rich-text into an ordinary <textarea>, so the form posts plain text
 * that the server checks and cleans; a preview shows it as the shop will.
 */

const button = "inline-flex h-8 min-w-8 items-center justify-center rounded-md border border-input bg-background px-2 text-sm hover:bg-muted focus-visible:outline-2 aria-pressed:bg-muted";
const SIZE_TAG = /\[\/?(sm|lg|xl)\]/g;

/** Start and end of the lines the selection touches. */
function lineRange(value: string, start: number, end: number): [number, number] {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const nl = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  return [from, nl === -1 ? value.length : nl];
}

export function DescriptionEditor({
  id,
  name,
  defaultValue,
  maxLength,
  dir,
  lang,
}: {
  id: string;
  name: string;
  defaultValue?: string;
  maxLength: number;
  dir: "rtl" | "ltr";
  lang: string;
}) {
  const t = useTranslations("AdminCatalog.editor");
  const [value, setValue] = useState(defaultValue ?? "");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  // After a save the page re-renders with the stored value (state adjusted during render, not in an effect).
  const [shownDefault, setShownDefault] = useState(defaultValue);
  if (shownDefault !== defaultValue) {
    setShownDefault(defaultValue);
    setValue(defaultValue ?? "");
  }

  /** Replaces value[from, to) and selects the new text (or puts the cursor at `caret`). */
  const replace = (from: number, to: number, text: string, caret?: number) => {
    const next = value.slice(0, from) + text + value.slice(to);
    if (next.length > maxLength) return;
    setValue(next);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (caret === undefined) el.setSelectionRange(from, from + text.length);
      else el.setSelectionRange(caret, caret);
    });
  };

  const selection = () => {
    const el = ref.current;
    return el ? [el.selectionStart, el.selectionEnd] : [value.length, value.length];
  };

  /** Sets the size of the selected text, or of the whole lines the cursor is on; null = normal size. */
  const applySize = (size: TextSize | null) => {
    let [start, end] = selection() as [number, number];
    if (start === end) [start, end] = lineRange(value, start, end);
    const chosen = value.slice(start, end);
    const lines = chosen.split("\n").map((line) => {
      const plain = line.replace(SIZE_TAG, "");
      if (!size || plain.trim() === "") return plain;
      // Keep a point mark outside the size, so the line stays a point.
      const m = /^([ \t]*(?:[•★] ?)?)(.*?)(\s*)$/u.exec(plain)!;
      return m[2] ? `${m[1]}[${size}]${m[2]}[/${size}]${m[3]}` : plain;
    });
    replace(start, end, lines.join("\n"));
  };

  /** Puts a dot or star point on each selected line, takes it off if they all have it. */
  const toggleBullet = (mark: string) => {
    const [start, end] = lineRange(value, ...(selection() as [number, number]));
    const lines = value.slice(start, end).split("\n");
    const has = (l: string) => l.trimStart().startsWith(mark);
    const allHave = lines.filter((l) => l.trim() !== "").every(has);
    const next = lines.map((l) => {
      if (l.trim() === "" && lines.length > 1) return l;
      const rest = l.trimStart().replace(/^[•★]\s?/u, "");
      return allHave ? rest : `${mark} ${rest}`;
    });
    const text = next.join("\n");
    replace(start, end, text, start + text.length);
  };

  const insertEmoji = (emoji: string) => {
    const [start, end] = selection() as [number, number];
    replace(start, end, emoji, start + emoji.length);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label={t("toolbar")} aria-controls={id}>
        <span className="text-xs text-muted-foreground">{t("size")}</span>
        <button type="button" className={button} onClick={() => applySize(null)} title={t("sizes.normal")}>
          {t("sizes.normal")}
        </button>
        {TEXT_SIZES.map((s) => (
          <button key={s} type="button" className={button} onClick={() => applySize(s)} title={t(`sizes.${s}`)}>
            <span className={s === "sm" ? "text-xs" : s === "lg" ? "text-base font-semibold" : "text-lg font-bold"}>{t(`sizes.${s}`)}</span>
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
        <button type="button" className={button} onClick={() => toggleBullet(DOT)} title={t("dot")} aria-label={t("dot")}>
          <span className="text-lg leading-none text-brand-orange">{DOT}</span>
        </button>
        <button type="button" className={button} onClick={() => toggleBullet(STAR)} title={t("star")} aria-label={t("star")}>
          <span className="leading-none text-brand-orange">{STAR}</span>
        </button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
        <button type="button" className={button} aria-expanded={emojiOpen} onClick={() => setEmojiOpen((o) => !o)} title={t("emoji")}>
          <span aria-hidden="true">😊</span>
          <span className="ms-1">{t("emoji")}</span>
        </button>
        <button type="button" className={button} aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
          {t("preview")}
        </button>
      </div>
      {emojiOpen ? (
        <div className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto rounded-md border bg-card p-2 sm:grid-cols-12" role="group" aria-label={t("emoji")}>
          {DESCRIPTION_EMOJIS.map((e) => (
            <button key={e} type="button" className="rounded p-1 text-xl leading-none hover:bg-muted" onClick={() => insertEmoji(e)} aria-label={e}>
              {e}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        ref={ref}
        id={id}
        name={name}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={maxLength}
        rows={7}
        dir={dir}
        lang={lang}
        className="w-full rounded-md border border-input bg-background p-2 text-base leading-7"
      />
      <div className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{t("hint")}</span>
        <span dir="ltr">
          {value.length}/{maxLength}
        </span>
      </div>
      {preview ? (
        <div className={cn("rounded-md border bg-card p-3 text-sm leading-7")} dir={dir} lang={lang}>
          <p className="mb-1 text-xs text-muted-foreground">{t("preview")}</p>
          {value.trim() ? <RichText text={value} /> : <p className="text-muted-foreground">{t("empty")}</p>}
        </div>
      ) : null}
    </div>
  );
}
