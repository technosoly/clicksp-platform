"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { toEnDigits } from "@/lib/persian-text";
import { cn } from "@/lib/utils/cn";

const LENGTH = 6;
const EMPTY: string[] = Array.from({ length: LENGTH }, () => "");

function digitsOf(raw: string): string {
  return toEnDigits(raw).replace(/\D/g, "");
}

/**
 * Six one-digit boxes for a login code, inside a <form>.
 * - Typing moves to the next box; Backspace on an empty box clears the previous one and moves back.
 * - Pasting or autofilling (autocomplete="one-time-code") spreads the digits over the boxes.
 * - Once all six digits are in, the form submits itself.
 * - Each new `error` (a new object per failed submit) shakes the boxes, shows a red ✕ with the
 *   message under them, clears the boxes and focuses the first one again.
 * The boxes stay left-to-right in both locales, so the code reads in the order it was sent.
 */
export function OtpInput({
  id,
  name = "code",
  error,
  autoFocus = true,
}: {
  /** id of the first box, for the field's <label htmlFor>. */
  id: string;
  name?: string;
  /** The failed result to react to; a new object each time the server answers with an error. */
  error?: { message: string; token: unknown };
  autoFocus?: boolean;
}) {
  const t = useTranslations("OtpInput");
  const { pending } = useFormStatus();
  const [digits, setDigits] = useState<string[]>(EMPTY);
  const [shaking, setShaking] = useState(false);
  const [shownError, setShownError] = useState<string | null>(null);
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const submitted = useRef(false);
  const code = digits.join("");
  const complete = code.length === LENGTH;

  const focusBox = (index: number) => {
    const box = boxes.current[Math.max(0, Math.min(LENGTH - 1, index))];
    box?.focus();
    box?.select();
  };

  // A new error from the server: shake, show the message, start again from the first box.
  const errorToken = error?.token;
  const errorMessage = error?.message;
  useEffect(() => {
    if (!errorToken || !errorMessage) return;
    setShownError(errorMessage);
    setShaking(true);
    setDigits(EMPTY);
    submitted.current = false;
    // Wait for the boxes to be enabled again after the submit.
    const timer = window.setTimeout(() => focusBox(0), 0);
    return () => window.clearTimeout(timer);
  }, [errorToken, errorMessage]);

  // All six digits in: submit once (the hidden field already holds the code).
  useEffect(() => {
    if (!complete) {
      submitted.current = false;
      return;
    }
    if (submitted.current) return;
    submitted.current = true;
    boxes.current[0]?.form?.requestSubmit();
  }, [complete]);

  /** Writes `incoming` digits starting at `start`, then focuses the box after the last one written. */
  const fill = (start: number, incoming: string) => {
    if (!incoming) return;
    setShownError(null);
    // A full code (paste, SMS autofill) always starts at the first box.
    const from = incoming.length >= LENGTH ? 0 : start;
    const next = [...digits];
    const chars = incoming.slice(0, LENGTH - from).split("");
    chars.forEach((d, i) => {
      next[from + i] = d;
    });
    setDigits(next);
    focusBox(from + chars.length);
  };

  const onChange = (index: number, raw: string) => {
    const typed = digitsOf(raw);
    if (!typed) {
      if (raw === "") setDigits((prev) => prev.map((d, i) => (i === index ? "" : d)));
      return;
    }
    // Typing over a filled box gives two characters; keep the new one.
    const prev = digits[index];
    const incoming = typed.length === 2 && prev && typed.startsWith(prev) ? typed.slice(1) : typed;
    fill(index, incoming);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      setShownError(null);
      if (digits[index]) {
        setDigits((prev) => prev.map((d, i) => (i === index ? "" : d)));
      } else if (index > 0) {
        setDigits((prev) => prev.map((d, i) => (i === index - 1 ? "" : d)));
        focusBox(index - 1);
      }
    } else if (event.key === "Delete") {
      event.preventDefault();
      setDigits((prev) => prev.map((d, i) => (i === index ? "" : d)));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusBox(index + 1);
    }
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    fill(index, digitsOf(event.clipboardData.getData("text")).slice(0, LENGTH));
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={code} />
      <div
        dir="ltr"
        data-testid="otp-boxes"
        className={cn("flex justify-center gap-1.5 sm:gap-3", shaking && "otp-shake")}
        onAnimationEnd={() => setShaking(false)}
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              boxes.current[index] = el;
            }}
            id={index === 0 ? id : undefined}
            aria-label={index === 0 ? undefined : t("digit", { n: index + 1, total: LENGTH })}
            aria-invalid={shownError ? true : undefined}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            autoFocus={autoFocus && index === 0}
            readOnly={pending}
            value={digit}
            onChange={(e) => onChange(index, e.target.value)}
            onKeyDown={(e) => onKeyDown(index, e)}
            onPaste={(e) => onPaste(index, e)}
            onFocus={(e) => e.target.select()}
            className={cn(
              "h-14 w-12 rounded-xl border-2 border-input bg-background text-center font-mono text-xl font-bold outline-none transition-colors sm:h-16 sm:w-14",
              "focus:border-primary focus:ring-2 focus:ring-primary/30",
              digit && "border-primary/60",
              shownError && "border-destructive",
              pending && "opacity-60",
            )}
          />
        ))}
      </div>
      {shownError ? (
        <p role="alert" data-testid="form-error" className="flex items-center justify-center gap-1.5 text-sm font-medium text-destructive">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
            <circle cx="12" cy="12" r="10" />
            <path d="m15 9-6 6M9 9l6 6" />
          </svg>
          <span>{shownError}</span>
        </p>
      ) : pending ? (
        <p aria-live="polite" className="text-center text-sm text-muted-foreground">
          {t("checking")}
        </p>
      ) : null}
    </div>
  );
}

