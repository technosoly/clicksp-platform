"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import type { ActionState } from "@/modules/identity/api/admin-action";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

const TONES = {
  default: "bg-brand-orange-strong text-white hover:bg-brand-orange-strong/90",
  secondary: "border bg-background hover:bg-accent",
  destructive: "border border-destructive/40 text-destructive hover:bg-destructive/10",
} as const;

/**
 * A one-button Server Action form small enough for a table row (publish,
 * archive, remove...). Shows a short error under the button when refused;
 * the server authorizes every submission.
 */
export function InlineAction({
  action,
  label,
  tone = "secondary",
  namespace = "AdminCatalog",
  children,
  testId,
  confirm,
}: {
  action: Action;
  label: string;
  tone?: keyof typeof TONES;
  namespace?: string;
  children?: ReactNode;
  testId?: string;
  /** Asks before submitting (for removals). */
  confirm?: string;
}) {
  const locale = useLocale();
  const t = useTranslations(namespace);
  const common = useTranslations("AdminForms");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const error = state.error
    ? t.has(`errors.${state.error}`)
      ? t(`errors.${state.error}`)
      : common.has(`errors.${state.error}`)
        ? common(`errors.${state.error}`)
        : common("errors.unexpected")
    : null;
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="inline-flex flex-col items-start gap-1"
      data-testid={testId}
    >
      <input type="hidden" name="locale" value={locale} />
      {children}
      <button type="submit" disabled={pending} className={cn("inline-flex h-9 items-center rounded-md px-3 text-sm font-medium disabled:opacity-60", TONES[tone])}>
        {pending ? common("working") : label}
      </button>
      {error ? (
        <span role="alert" className="max-w-48 text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </form>
  );
}
