"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { checkCss, LIMITS } from "@/modules/appearance/domain/document";
import { ConfirmDialog } from "./confirm-dialog";

/** A sample rule shown in the empty field (code, the same in both languages). */
const EXAMPLE = '[data-look="home.slider"] {\n  margin-block: 24px;\n}';

/**
 * The page's custom CSS ("code" mode). Locked until the Super Admin
 * confirms, because a typo here can spoil the page's look. Only CSS is
 * accepted (no markup, scripts or outside files); the preview shows it as
 * it is typed, and "back to published" / "remove" undo it.
 */
export function CodePanel({
  pageName,
  css,
  publishedCss,
  generated,
  unlocked,
  onUnlock,
  onChange,
}: {
  pageName: string;
  css: string;
  publishedCss: string;
  generated: string;
  unlocked: boolean;
  onUnlock: () => void;
  onChange: (css: string) => void;
}) {
  const t = useTranslations("AdminAppearance.code");
  const tc = useTranslations("AdminAppearance");
  const [asking, setAsking] = useState<"unlock" | "remove" | null>(null);
  const problem = css ? checkCss(css) : null;

  if (!unlocked) {
    return (
      <div className="space-y-3 rounded-xl border border-brand-orange/40 bg-brand-orange/5 p-4">
        <h3 className="font-semibold">{t("lockedTitle")}</h3>
        <p className="text-sm leading-7 text-muted-foreground">{t("lockedHelp")}</p>
        <Button type="button" variant="outline" onClick={() => setAsking("unlock")} data-testid="look-code-unlock">
          {t("unlock")}
        </Button>
        <ConfirmDialog
          open={asking === "unlock"}
          title={t("confirmTitle")}
          confirmLabel={t("confirmYes")}
          cancelLabel={tc("cancel")}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            onUnlock();
          }}
          testId="look-code-confirm"
        >
          <p>{t("confirmText", { page: pageName })}</p>
          <p>{t("confirmSafety")}</p>
        </ConfirmDialog>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs leading-6 text-muted-foreground">{t("help")}</p>
      <label htmlFor="look-code" className="text-sm font-semibold">
        {t("label", { page: pageName })}
      </label>
      <textarea
        id="look-code"
        dir="ltr"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        maxLength={LIMITS.css}
        value={css}
        onChange={(e) => onChange(e.target.value)}
        rows={16}
        aria-invalid={problem ? true : undefined}
        aria-describedby="look-code-status"
        placeholder={EXAMPLE}
        className="w-full rounded-xl border border-input bg-brand-charcoal p-3 font-mono text-[13px] leading-6 text-brand-offwhite caret-brand-orange selection:bg-brand-orange/40 focus-visible:outline-2 focus-visible:outline-brand-orange aria-invalid:border-destructive"
        data-testid="look-code-input"
      />
      <p id="look-code-status" role={problem ? "alert" : "status"} className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {problem ? t(`problems.${problem}`) : t("size", { used: css.length, max: LIMITS.css })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={css === publishedCss} onClick={() => onChange(publishedCss)}>
          {t("backToPublished")}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={!css} onClick={() => setAsking("remove")}>
          {t("remove")}
        </Button>
      </div>
      <ConfirmDialog
        open={asking === "remove"}
        title={t("removeTitle")}
        confirmLabel={t("remove")}
        cancelLabel={tc("cancel")}
        tone="danger"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          onChange("");
        }}
        testId="look-code-remove"
      >
        <p>{t("removeText")}</p>
      </ConfirmDialog>
      {generated ? (
        <details className="rounded-xl border bg-background p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("generated")}</summary>
          <pre dir="ltr" className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-5 text-muted-foreground">
            {generated}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
