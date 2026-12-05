"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { checkText, messageArgs, type LookDocument } from "@/modules/appearance/domain/document";
import { cn } from "@/lib/utils/cn";

type Entry = { key: string; fa: string; en: string };

const input = "w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-brand-orange";

/**
 * The wording a page shows, each line next to its built-in text. An empty
 * field uses the built-in text. {placeholders} (a number, a name...) must
 * stay as they are; the field says so when one is missing.
 */
export function TextPanel({ entries, text, onChange }: { entries: Entry[]; text: LookDocument["text"]; onChange: (key: string, locale: "fa" | "en", value: string) => void }) {
  const t = useTranslations("AdminAppearance.texts");
  const [query, setQuery] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (onlyChanged && !text[e.key]?.fa && !text[e.key]?.en) return false;
      if (!q) return true;
      return [e.fa, e.en, text[e.key]?.fa ?? "", text[e.key]?.en ?? ""].some((s) => s.toLowerCase().includes(q));
    });
  }, [entries, text, query, onlyChanged]);

  if (entries.length === 0) return <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t("none")}</p>;

  return (
    <div className="space-y-3">
      <p className="text-xs leading-6 text-muted-foreground">{t("help")}</p>
      <div className="flex items-center gap-2">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} className={cn(input, "h-9")} data-testid="look-text-search" />
        <label className="flex shrink-0 items-center gap-1.5 text-xs">
          <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} className="size-4 accent-brand-orange-strong" />
          {t("onlyChanged")}
        </label>
      </div>
      <ul className="space-y-2.5">
        {shown.map((e) => {
          const args = messageArgs(e.fa) ?? [];
          return (
            <li key={e.key} className="space-y-1.5 rounded-xl border bg-background p-3" data-testid="look-text-row">
              <p className="text-[13px] font-medium leading-6">{e.fa}</p>
              {args.length ? <p className="text-[11px] text-muted-foreground">{t("keep", { list: args.map((a) => `{${a}}`).join(" ") })}</p> : null}
              {(["fa", "en"] as const).map((locale) => {
                const value = text[e.key]?.[locale] ?? "";
                const problem = value ? checkText(value, locale === "fa" ? e.fa : e.en) : null;
                return (
                  <div key={locale}>
                    <input
                      dir={locale === "fa" ? "rtl" : "ltr"}
                      lang={locale}
                      value={value}
                      placeholder={locale === "fa" ? e.fa : e.en}
                      aria-label={`${t(locale)}: ${e.fa}`}
                      aria-invalid={problem ? true : undefined}
                      onChange={(ev) => onChange(e.key, locale, ev.target.value)}
                      className={cn(input, problem && "border-destructive")}
                      data-testid={`look-text-${locale}`}
                    />
                    {problem ? (
                      <p role="alert" className="mt-1 text-xs text-destructive">
                        {t(`problems.${problem}`)}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{t("noMatch")}</p> : null}
    </div>
  );
}
