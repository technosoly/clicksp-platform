"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/i18n/dates";

/**
 * Published versions of the page and of the site-wide settings. Taking one
 * back puts it in the draft (nothing goes live until it is published again),
 * so a wrong choice is undone by taking back the newer one.
 */

export type Revision = { revisionNo: number; restoredFrom: number | null; publishedAt: string; by: string };

export function HistoryDialog({
  open,
  pageTitle,
  page,
  site,
  locale,
  busy,
  onRestorePage,
  onRestoreSite,
  onClose,
}: {
  open: boolean;
  pageTitle: string;
  page: Revision[];
  site: Revision[];
  locale: "fa" | "en";
  busy: boolean;
  onRestorePage: (n: number) => void;
  onRestoreSite: (n: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations("BuilderEditor.history");
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"page" | "site">("page");
  const [asking, setAsking] = useState<{ kind: "page" | "site"; n: number } | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  const close = () => {
    setAsking(null);
    onClose();
  };
  const list = tab === "page" ? page : site;
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-[0_24px_64px_rgb(0_0_0/0.28)] backdrop:bg-brand-charcoal/50"
      data-testid="pb-history"
    >
      <div className="space-y-3 p-6">
        <h2 className="text-lg font-bold">{t("title")}</h2>
        <p className="text-sm leading-6 text-muted-foreground">{t("help")}</p>
        <div role="tablist" className="flex gap-1 border-b">
          {(["page", "site"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 pb-2 text-sm ${tab === k ? "border-brand-orange-strong font-semibold" : "border-transparent text-muted-foreground"}`}>
              {k === "page" ? pageTitle : t("site")}
            </button>
          ))}
        </div>
        {list.length ? (
          <ol className="max-h-80 space-y-1 overflow-y-auto">
            {list.map((r, i) => (
              <li key={r.revisionNo} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">
                    {t("version", { number: r.revisionNo })}
                    {i === 0 ? <span className="ms-2 rounded bg-success/10 px-1.5 text-[11px] text-success">{t("live")}</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(new Date(r.publishedAt), locale, { dateStyle: "medium", timeStyle: "short" })}
                    {r.by ? ` · ${r.by}` : ""}
                    {r.restoredFrom ? ` · ${t("restoredFrom", { number: r.restoredFrom })}` : ""}
                  </p>
                </div>
                {asking?.kind === tab && asking.n === r.revisionNo ? (
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => setAsking(null)}>
                      {t("no")}
                    </Button>
                    <Button type="button" size="sm" disabled={busy} onClick={() => (tab === "page" ? onRestorePage(r.revisionNo) : onRestoreSite(r.revisionNo))} data-testid="pb-history-confirm">
                      {t("yes")}
                    </Button>
                  </div>
                ) : (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsking({ kind: tab, n: r.revisionNo })} data-testid="pb-history-restore">
                    {t("restore")}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t("empty")}</p>
        )}
      </div>
      <div className="flex justify-end border-t bg-muted/60 px-6 py-4">
        <Button type="button" variant="outline" onClick={close}>
          {t("close")}
        </Button>
      </div>
    </dialog>
  );
}
