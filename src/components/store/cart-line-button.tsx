"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils/cn";

/** A +, − or remove button in the cart drawer; disabled while its change is saved. */
export function CartLineButton({ name, value, label, className, children, testId, disabled }: {
  name: string;
  value: string;
  label: string;
  className?: string;
  children: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      aria-label={label}
      title={label}
      disabled={pending || disabled}
      className={cn("inline-flex size-9 items-center justify-center disabled:opacity-40", pending && "animate-pulse", className)}
      data-testid={testId}
    >
      {children}
    </button>
  );
}
