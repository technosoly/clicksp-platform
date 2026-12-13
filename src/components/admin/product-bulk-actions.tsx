"use client";

import { useLocale, useTranslations } from "next-intl";
import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import { ActionFeedback } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/identity/api/admin-action";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

/**
 * The bar above the admin products list for working on many products at
 * once: "select all" and one button (move to archive, or delete in the
 * archive). The row checkboxes sit in the rows and join this form through
 * their `form` attribute. The server checks every product on its own.
 */
export function ProductBulkActions({
  formId,
  action,
  label,
  confirmKey,
  tone,
  testId,
}: {
  formId: string;
  action: Action;
  label: string;
  /** AdminCatalog message with {count}. */
  confirmKey: string;
  tone: "destructive" | "secondary";
  testId?: string;
}) {
  const t = useTranslations("AdminCatalog");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const allRef = useRef<HTMLInputElement>(null);

  const boxes = useCallback(() => [...document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"][name="productIds"]`)], [formId]);
  const recount = useCallback(() => {
    const all = boxes();
    const checked = all.filter((b) => b.checked).length;
    setCount(checked);
    setTotal(all.length);
    if (allRef.current) {
      allRef.current.checked = all.length > 0 && checked === all.length;
      allRef.current.indeterminate = checked > 0 && checked < all.length;
    }
  }, [boxes]);

  useEffect(() => {
    recount();
    const onChange = (e: Event) => {
      if (e.target instanceof HTMLInputElement && e.target.getAttribute("form") === formId) recount();
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, [formId, recount]);
  // After the list re-renders (rows archived or deleted), count again.
  useEffect(() => {
    if (state.ok) for (const b of boxes()) b.checked = false;
    recount();
  }, [state, boxes, recount]);

  return (
    <form
      id={formId}
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || count === 0) return;
        if (!window.confirm(t(confirmKey, { count }))) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="space-y-2 border-b px-3 py-2.5 sm:px-4"
      data-testid={testId}
    >
      <input type="hidden" name="locale" value={locale} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            ref={allRef}
            type="checkbox"
            className="size-4 accent-brand-orange-strong"
            disabled={total === 0}
            onChange={(e) => {
              for (const b of boxes()) b.checked = e.currentTarget.checked;
              recount();
            }}
            data-testid="admin-bulk-select-all"
          />
          {t("bulkSelectAll")}
        </label>
        <span className="text-sm text-muted-foreground" data-testid="admin-bulk-count">
          {t("bulkSelected", { count })}
        </span>
        <Button type="submit" size="sm" variant={tone} disabled={pending || count === 0} data-testid={testId ? `${testId}-submit` : undefined}>
          {pending ? t("bulkWorking") : label}
        </Button>
      </div>
      <ActionFeedback state={state} namespace="AdminCatalog" />
    </form>
  );
}
