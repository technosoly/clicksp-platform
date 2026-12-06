"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/i18n/dates";
import { cn } from "@/lib/utils/cn";
import { createBuilderPageAction, deleteBuilderPageAction, unpublishBuilderPageAction, updateBuilderPageMetaAction, type BuilderActionResult } from "@/modules/pagebuilder/api/builder-actions";
import { SLUG_MAX } from "@/modules/pagebuilder/domain/pages";
import { ConfirmDialog } from "./legacy/confirm-dialog";
import { control, Icon, iconButton, PATHS } from "./ui";

/** Page management: open, create, copy, rename, change the address, unpublish and delete pages. */

export type PageItem = {
  id: string;
  systemKey: string | null;
  slug: string | null;
  titleFa: string;
  titleEn: string;
  isPublished: boolean;
  region: boolean;
  lastRevision: number | null;
  lastPublishedAt: string | null;
};

type MetaDialog = { mode: "create" | "copy" | "edit"; page: PageItem | null };

export function PagesPanel({
  pages,
  current,
  locale,
  onOpen,
  onChanged,
  report,
}: {
  pages: PageItem[];
  current: string;
  locale: "fa" | "en";
  onOpen: (id: string) => void;
  onChanged: (open?: string) => void;
  report: (r: BuilderActionResult) => boolean;
}) {
  const t = useTranslations("BuilderEditor.pages");
  const tc = useTranslations("BuilderEditor");
  const [meta, setMeta] = useState<MetaDialog | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "delete" | "unpublish"; page: PageItem } | null>(null);
  const [busy, setBusy] = useState(false);
  const title = (p: PageItem) => (locale === "en" ? p.titleEn || p.titleFa : p.titleFa);
  const groups: [string, PageItem[]][] = [
    [t("regions"), pages.filter((p) => p.region)],
    [t("store"), pages.filter((p) => p.systemKey && !p.region)],
    [t("custom"), pages.filter((p) => !p.systemKey)],
  ];

  const run = async (fn: () => Promise<BuilderActionResult>, after: (r: BuilderActionResult) => void) => {
    setBusy(true);
    try {
      const r = await fn();
      if (report(r)) after(r);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="pb-pages">
      <div className="border-b p-3">
        <Button type="button" size="sm" className="w-full" onClick={() => setMeta({ mode: "create", page: null })} data-testid="pb-page-new">
          <Icon d={PATHS.plus} />
          {t("new")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {groups.map(([name, list]) =>
          list.length ? (
            <section key={name}>
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{name}</h3>
              <ul className="space-y-1">
                {list.map((p) => (
                  <li key={p.id} className={cn("group rounded-lg border", p.id === current ? "border-brand-orange-strong bg-brand-orange/5" : "bg-background")}>
                    <div className="flex items-center gap-1 ps-2.5 pe-1">
                      <button type="button" onClick={() => onOpen(p.id)} className="min-w-0 flex-1 py-2 text-start" data-testid="pb-page-open">
                        <span className="block truncate text-sm font-medium">{title(p)}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          {p.slug ? (
                            <span dir="ltr" className="truncate">
                              /{p.slug}
                            </span>
                          ) : null}
                          <span className={cn("rounded px-1", p.isPublished ? "bg-success/10 text-success" : "bg-muted")}>{p.isPublished ? t("published") : t("draft")}</span>
                          {p.lastPublishedAt ? <span>{formatDate(new Date(p.lastPublishedAt), locale)}</span> : null}
                        </span>
                      </button>
                      <button type="button" className={iconButton} title={t("edit")} aria-label={t("edit")} onClick={() => setMeta({ mode: "edit", page: p })}>
                        <Icon d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
                      </button>
                      <button type="button" className={iconButton} title={t("copy")} aria-label={t("copy")} onClick={() => setMeta({ mode: "copy", page: p })}>
                        <Icon d={PATHS.duplicate} />
                      </button>
                      {p.slug && p.isPublished ? (
                        <a className={iconButton} href={`/${locale}/${p.slug}`} target="_blank" rel="noopener noreferrer" title={t("view")} aria-label={t("view")}>
                          <Icon d={PATHS.external} />
                        </a>
                      ) : null}
                      {!p.systemKey && p.isPublished ? (
                        <button type="button" className={iconButton} title={t("unpublish")} aria-label={t("unpublish")} onClick={() => setConfirm({ kind: "unpublish", page: p })}>
                          <Icon d={PATHS.eyeOff} />
                        </button>
                      ) : null}
                      {!p.systemKey ? (
                        <button type="button" className={cn(iconButton, "hover:text-destructive")} title={t("delete")} aria-label={t("delete")} onClick={() => setConfirm({ kind: "delete", page: p })}>
                          <Icon d={PATHS.trash} />
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>

      <PageMetaDialog
        state={meta}
        busy={busy}
        onClose={() => setMeta(null)}
        onSubmit={(input) => {
          const m = meta!;
          void run(
            () => (m.mode === "edit" ? updateBuilderPageMetaAction(locale, m.page!.id, input) : createBuilderPageAction(locale, input, m.mode === "copy" ? m.page!.id : null)),
            (r) => {
              setMeta(null);
              onChanged(m.mode === "edit" ? undefined : r.ok ? r.id : undefined);
            },
          );
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? t(confirm.kind === "delete" ? "deleteTitle" : "unpublishTitle", { page: title(confirm.page) }) : ""}
        confirmLabel={confirm?.kind === "delete" ? t("delete") : t("unpublish")}
        cancelLabel={tc("cancel")}
        tone="danger"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm!;
          setConfirm(null);
          void run(
            () => (c.kind === "delete" ? deleteBuilderPageAction(locale, c.page.id) : unpublishBuilderPageAction(locale, c.page.id)),
            () => onChanged(c.kind === "delete" && c.page.id === current ? (pages.find((p) => p.systemKey === "home")?.id ?? undefined) : undefined),
          );
        }}
        testId="pb-page-confirm"
      >
        <p>{confirm?.kind === "delete" ? t("deleteText") : t("unpublishText")}</p>
      </ConfirmDialog>
    </div>
  );
}

function PageMetaDialog({ state, busy, onClose, onSubmit }: { state: MetaDialog | null; busy: boolean; onClose: () => void; onSubmit: (input: { titleFa: string; titleEn: string; slug?: string }) => void }) {
  const t = useTranslations("BuilderEditor.pages");
  const tc = useTranslations("BuilderEditor");
  const ref = useRef<HTMLDialogElement>(null);
  const [titleFa, setTitleFa] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [slug, setSlug] = useState("");
  const system = !!state?.page?.systemKey && state.mode === "edit";
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (state && !d.open) {
      const p = state.page;
      setTitleFa(state.mode === "copy" && p ? t("copyOf", { title: p.titleFa }) : (p?.titleFa ?? ""));
      setTitleEn(state.mode === "copy" && p ? (p.titleEn ? t("copyOfEn", { title: p.titleEn }) : "") : (p?.titleEn ?? ""));
      setSlug(state.mode === "edit" ? (p?.slug ?? "") : state.mode === "copy" && p?.slug ? `${p.slug}-2` : "");
      d.showModal();
    } else if (!state && d.open) d.close();
  }, [state, t]);
  const slugOk = system || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-[0_24px_64px_rgb(0_0_0/0.28)] backdrop:bg-brand-charcoal/50"
      data-testid="pb-page-dialog"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!titleFa.trim() || !slugOk) return;
          onSubmit({ titleFa, titleEn, ...(system ? {} : { slug }) });
        }}
      >
        <div className="space-y-3 p-6">
          <h2 className="text-lg font-bold">{state ? t(`dialog.${state.mode}`) : ""}</h2>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("titleFa")}</span>
            <input required maxLength={200} dir="rtl" value={titleFa} onChange={(e) => setTitleFa(e.target.value)} className={control} name="titleFa" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("titleEn")}</span>
            <input maxLength={200} dir="ltr" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className={control} name="titleEn" />
          </label>
          {!system ? (
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("slug")}</span>
              <div className="flex items-center gap-1" dir="ltr">
                <span className="text-xs text-muted-foreground">/fa/</span>
                <input required maxLength={SLUG_MAX} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} className={cn(control, "font-mono text-xs", slug && !slugOk && "border-destructive")} name="slug" />
              </div>
              <span className="block text-[11px] leading-5 text-muted-foreground">{t("slugHelp")}</span>
            </label>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t bg-muted/60 px-6 py-4">
          <Button type="button" variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button type="submit" disabled={busy || !titleFa.trim() || !slugOk}>
            {state?.mode === "edit" ? tc("save") : t("create")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
