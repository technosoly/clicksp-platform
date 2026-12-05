"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * A native modal <dialog> for the few steps that can spoil the site's look
 * (opening the code editor, publishing, resetting). Escape or "cancel" closes
 * it without doing anything; focus starts on the safe choice.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  tone = "default",
  onConfirm,
  onCancel,
  testId,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  tone?: "default" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-[0_24px_64px_rgb(0_0_0/0.28)] backdrop:bg-brand-charcoal/50"
      aria-labelledby={testId ? `${testId}-title` : undefined}
      data-testid={testId}
    >
      <div className="space-y-3 p-6">
        <h2 id={testId ? `${testId}-title` : undefined} className="text-lg font-bold">
          {title}
        </h2>
        <div className="space-y-2 text-sm leading-7 text-muted-foreground">{children}</div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t bg-muted/60 px-6 py-4">
        <Button autoFocus type="button" variant="outline" onClick={onCancel} data-testid={testId ? `${testId}-cancel` : undefined}>
          {cancelLabel}
        </Button>
        <Button type="button" variant={tone === "danger" ? "destructive" : "default"} onClick={onConfirm} data-testid={testId ? `${testId}-confirm` : undefined}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
