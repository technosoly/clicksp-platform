"use client";

import { useLocale, useTranslations } from "next-intl";
import { startTransition, useActionState, useRef } from "react";
import type { ActionState } from "@/modules/identity/api/admin-action";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

/**
 * An empty square slot of the product gallery: choosing a photo (or a short
 * video) uploads it at once. Photos are made square on the server; the
 * server checks every file by its bytes.
 */
export function MediaUploadSlot({ action, productId, testId }: { action: Action; productId: string; testId?: string }) {
  const t = useTranslations("AdminCatalog");
  const common = useTranslations("AdminForms");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  const error = state.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : common.has(`errors.${state.error}`) ? common(`errors.${state.error}`) : common("errors.unexpected")) : null;
  return (
    <form ref={formRef} action={formAction} className="contents" data-testid={testId}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="productId" value={productId} />
      <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-2 text-center text-xs text-muted-foreground hover:border-brand-orange hover:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <span aria-hidden className="text-2xl leading-none">
          {pending ? "…" : "+"}
        </span>
        <span>{pending ? common("working") : t("addMedia")}</span>
        {error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : null}
        <input
          type="file"
          name="image"
          accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            if (!e.currentTarget.files?.length || !formRef.current) return;
            const data = new FormData(formRef.current);
            startTransition(() => formAction(data));
            e.currentTarget.value = "";
          }}
        />
      </label>
    </form>
  );
}
