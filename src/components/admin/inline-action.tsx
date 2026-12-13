"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import type { ActionState } from "@/modules/identity/api/admin-action";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

const TONES = {
  default: "bg-brand-orange-strong text-white hover:bg-brand-orange-strong/90",
  outline: "border border-brand-orange-strong/50 text-brand-orange-strong hover:bg-brand-orange-strong/10",
  secondary: "border bg-background hover:bg-accent",
  destructive: "border border-destructive/40 text-destructive hover:bg-destructive/10",
} as const;

const SIZES = {
  md: "h-9 px-3 text-sm",
  sm: "h-7 px-2 text-xs",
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
  size = "md",
  namespace = "AdminCatalog",
  children,
  testId,
  confirm,
  doneLabel,
}: {
  action: Action;
  label: string;
  tone?: keyof typeof TONES;
  /** "sm" for secondary row actions next to bigger buttons. */
  size?: keyof typeof SIZES;
  namespace?: string;
  children?: ReactNode;
  testId?: string;
  /** Asks before submitting (for removals). */
  confirm?: string;
  /** Shown under the button after a success (for actions that don't change the row, like "Send to Telegram"). */
  doneLabel?: string;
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
      <button type="submit" disabled={pending} className={cn("inline-flex items-center whitespace-nowrap rounded-md font-medium disabled:opacity-60", SIZES[size], TONES[tone])}>
        {pending ? common("working") : label}
      </button>
      {error ? (
        <span role="alert" className="max-w-48 text-xs text-destructive">
          {error}
        </span>
      ) : state.ok && doneLabel ? (
        <span role="status" className="max-w-48 text-xs text-success">
          {doneLabel}
        </span>
      ) : null}
    </form>
  );
}
