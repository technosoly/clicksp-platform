"use client";

import { memo, useEffect, useRef, useState } from "react";
import { richFromDom } from "@/components/builder/canvas/rich-dom";
import { RichView } from "@/components/builder/render/rich";
import { safeHref, type RichText } from "@/modules/pagebuilder/domain/rich-text";
import { cn } from "@/lib/utils/cn";

/**
 * A small rich text field: paragraphs, headings, quotes, lists, bold,
 * italic, underline and links. What is typed is read back from the field's
 * DOM into the document's own structure (richFromDom), which only keeps those
 * things, so pasted markup and styles never reach the page.
 */

type Labels = { apply: string; bold: string; italic: string; underline: string; link: string; linkPrompt: string; paragraph: string; h2: string; h3: string; quote: string; ul: string; ol: string };

/** Drawn once per mount: the browser owns the field's DOM while it is edited. */
const Initial = memo(function Initial({ blocks }: { blocks: RichText }) {
  return <RichView blocks={blocks} />;
});

function Tool({ title, onClick, text, cls = "" }: { title: string; onClick: () => void; text: string; cls?: string }) {
  return (
    <button type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={cn("inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs hover:bg-accent", cls)}>
      {text}
    </button>
  );
}

export function RichEditor({ value, onChange, dir, labels, label }: { value: RichText; onChange: (v: RichText) => void; dir: "rtl" | "ltr"; labels: Labels; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const emitted = useRef(JSON.stringify(value));
  const [mount, setMount] = useState({ n: 0, blocks: value });
  const [askLink, setAskLink] = useState<string | null>(null);
  const saved = useRef<Range | null>(null);

  // Changed elsewhere (in the canvas, undo): draw the field afresh.
  useEffect(() => {
    const json = JSON.stringify(value);
    if (json !== emitted.current) {
      emitted.current = json;
      setMount((m) => ({ n: m.n + 1, blocks: value }));
    }
  }, [value]);

  const emit = () => {
    if (!ref.current) return;
    const blocks = richFromDom(ref.current);
    emitted.current = JSON.stringify(blocks);
    onChange(blocks);
  };
  const exec = (command: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    emit();
  };

  return (
    <div className="rounded-lg border border-input bg-background focus-within:outline-2 focus-within:outline-brand-orange">
      <div className="flex flex-wrap items-center gap-0.5 border-b p-1" role="toolbar" aria-label={label}>
        <Tool title={labels.bold} onClick={() => exec("bold")} text="B" cls="font-bold" />
        <Tool title={labels.italic} onClick={() => exec("italic")} text="I" cls="italic" />
        <Tool title={labels.underline} onClick={() => exec("underline")} text="U" cls="underline" />
        <Tool
          title={labels.link}
          onClick={() => {
            const sel = window.getSelection();
            saved.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
            setAskLink("");
          }}
          text="🔗"
        />
        <span className="mx-1 h-4 w-px bg-border" />
        <Tool title={labels.paragraph} onClick={() => exec("formatBlock", "p")} text="¶" />
        <Tool title={labels.h2} onClick={() => exec("formatBlock", "h2")} text="H2" />
        <Tool title={labels.h3} onClick={() => exec("formatBlock", "h3")} text="H3" />
        <Tool title={labels.quote} onClick={() => exec("formatBlock", "blockquote")} text="❝" />
        <Tool title={labels.ul} onClick={() => exec("insertUnorderedList")} text="•" />
        <Tool title={labels.ol} onClick={() => exec("insertOrderedList")} text="1." />
      </div>
      {askLink !== null ? (
        <form
          className="flex gap-1 border-b p-1"
          onSubmit={(e) => {
            e.preventDefault();
            const href = safeHref(askLink.trim());
            setAskLink(null);
            if (!href || !saved.current) return;
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(saved.current);
            exec("createLink", href);
          }}
        >
          <input autoFocus dir="ltr" value={askLink} onChange={(e) => setAskLink(e.target.value)} placeholder={labels.linkPrompt} aria-label={labels.linkPrompt} className="h-8 min-w-0 flex-1 rounded border border-input px-2 text-sm" />
          <button type="submit" className="h-8 rounded bg-brand-orange-strong px-3 text-xs font-semibold text-white">
            {labels.apply}
          </button>
        </form>
      ) : null}
      <div
        key={mount.n}
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        dir={dir}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }}
        className="pb-rich min-h-24 max-h-80 overflow-y-auto p-2.5 text-sm leading-7 outline-none [&_h2]:text-lg [&_h2]:font-bold [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5 [&_a]:text-brand-orange-strong [&_a]:underline [&_blockquote]:border-s-4 [&_blockquote]:ps-3"
      >
        <Initial blocks={mount.blocks} />
      </div>
    </div>
  );
}
