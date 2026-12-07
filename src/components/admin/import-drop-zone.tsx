"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";

const ACCEPTED = [".xlsx", ".csv"] as const;
const ACCEPT_ATTR = ".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";

/** Why a chosen file cannot be sent, judged from its name and size only; the server checks the bytes again. */
export function importFileProblem(file: { name: string; size: number }, maxBytes: number): "old_xls" | "not_spreadsheet" | "file_too_large" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) return "old_xls";
  if (!ACCEPTED.some((ext) => name.endsWith(ext))) return "not_spreadsheet";
  if (file.size > maxBytes) return "file_too_large";
  return null;
}

/**
 * A large dashed box for the product import file: a "choose Excel file"
 * button, drag and drop, and the chosen file's name. It wraps an ordinary
 * file input named `file`, so the surrounding form sends it as before.
 */
export function ImportDropZone({ maxBytes }: { maxBytes: number }) {
  const t = useTranslations("AdminImports.dropZone");
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [problem, setProblem] = useState<ReturnType<typeof importFileProblem>>(null);
  const [over, setOver] = useState(false);

  // The form resets its fields after a successful upload: forget the name too.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setFile(null);
      setProblem(null);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  function take(files: FileList | null) {
    const input = inputRef.current;
    const chosen = files?.[0];
    if (!input || !chosen) return;
    const why = importFileProblem(chosen, maxBytes);
    setProblem(why);
    if (why) {
      input.value = "";
      setFile(null);
      return;
    }
    if (input.files !== files) {
      const transfer = new DataTransfer();
      transfer.items.add(chosen);
      input.files = transfer.files;
    }
    setFile({ name: chosen.name, size: chosen.size });
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files);
  }

  const kb = file ? Math.max(1, Math.round(file.size / 1024)) : 0;
  return (
    <div className="space-y-2">
      <label
        htmlFor="import-file"
        onDragEnter={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          "flex min-h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
          over ? "border-brand-orange bg-accent" : file ? "border-success bg-success/5" : "border-muted-foreground/40 bg-muted/40 hover:border-brand-orange hover:bg-accent/60",
        )}
        data-testid="admin-import-dropzone"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-10 text-brand-orange" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V4m0 0-4 4m4-4 4 4" />
          <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
        {file ? (
          <span className="space-y-1">
            <span className="block break-all font-semibold" dir="auto" data-testid="admin-import-file-name">
              {file.name}
            </span>
            <span className="block text-xs text-muted-foreground">
              {t("size", { kb: formatCount(kb, locale) })} · {t("change")}
            </span>
          </span>
        ) : (
          <span className="space-y-1">
            <span className="block text-base font-semibold">{t("title")}</span>
            <span className="block text-sm text-muted-foreground">{t("or")}</span>
          </span>
        )}
        <span className="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm">{file ? t("chooseAnother") : t("choose")}</span>
        <span className="text-xs text-muted-foreground">{t("types")}</span>
        <input
          ref={inputRef}
          id="import-file"
          name="file"
          type="file"
          accept={ACCEPT_ATTR}
          aria-label={t("label")}
          className="sr-only"
          onChange={(e) => take(e.currentTarget.files)}
          data-testid="admin-import-file"
        />
      </label>
      {problem ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="admin-import-file-problem">
          {t(`problems.${problem}`)}
        </p>
      ) : null}
    </div>
  );
}
