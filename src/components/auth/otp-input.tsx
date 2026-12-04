"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { toEnDigits } from "@/lib/persian-text";
import { cn } from "@/lib/utils/cn";

function digitsOf(raw: string): string {
  return toEnDigits(raw).replace(/\D/g, "");
}

const emptyDigits = (length: number): string[] => Array.from({ length }, () => "");

/** WebOTP (Chrome on Android): the browser reads the code from an SMS that ends with "@host #code". */
interface OtpCredential extends Credential {
  code: string;
}

/**
 * One-digit boxes for a login code (six by default) or a mobile number, inside a <form>.
 * - Typing moves to the next box; Backspace on an empty box clears the previous one and moves back.
 * - Pasting or autofilling (autocomplete="one-time-code") spreads the digits over the boxes.
 * - Once all six digits are in, the form submits itself.
 * - Each new `error` (a new object per failed submit) shakes the boxes, shows a red ✕ with the
 *   message under them, clears the boxes and focuses the first one again.
 * - With `webOtp`, Chrome on Android asks to read the code from the SMS (WebOTP API) and fills it in,
 *   which submits the form. iPhones offer the code above the keyboard (autocomplete="one-time-code").
 * - `clearOnError={false}` keeps the digits after an error (for the phone number).
 * The boxes stay left-to-right in both locales, so the code reads in the order it was sent.
 */
export function OtpInput({
  id,
  name = "code",
  error,
  autoFocus = true,
  length = 6,
  autoComplete = "one-time-code",
  webOtp = false,
  clearOnError = true,
  defaultValue = "",
  normalizePaste,
  groups,
  testId = "otp-boxes",
}: {
  /** id of the first box, for the field's <label htmlFor>. */
  id: string;
  name?: string;
  /** The failed result to react to; a new object each time the server answers with an error. */
  error?: { message: string; token: unknown };
  autoFocus?: boolean;
  /** Number of boxes. */
  length?: number;
  /** autocomplete of the first box: "one-time-code" for codes, "tel-national" for a phone number. */
  autoComplete?: string;
  /** Read the code from the SMS with the WebOTP API where the browser supports it. */
  webOtp?: boolean;
  clearOnError?: boolean;
  defaultValue?: string;
  /** Turns pasted or autofilled text (more than one digit) into the digits to fill in. */
  normalizePaste?: (raw: string) => string;
  /** Box counts of visual groups, e.g. [4, 3, 4] for 0912 123 4567; a small gap separates them. */
  groups?: number[];
  testId?: string;
}) {
  const t = useTranslations("OtpInput");
  const { pending } = useFormStatus();
  const LENGTH = length;
  const EMPTY = emptyDigits(LENGTH);
  const [digits, setDigits] = useState<string[]>(() => {
    const initial = digitsOf(defaultValue).slice(0, LENGTH).split("");
    return EMPTY.map((_, i) => initial[i] ?? "");
  });
  const [shaking, setShaking] = useState(false);
  const [shownError, setShownError] = useState<string | null>(null);
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const code = digits.join("");
  const complete = code.length === LENGTH;
  // A value that is already complete when the form appears (e.g. the number after an error) is not resent.
  const submitted = useRef(complete);
  // Group boundaries: indexes that start a new group get a wider gap before them.
  const groupStarts = new Set<number>();
  (groups ?? []).reduce((start, size) => {
    if (start > 0) groupStarts.add(start);
    return start + size;
  }, 0);
  const compact = LENGTH > 6;

  const focusBox = (index: number) => {
    const box = boxes.current[Math.max(0, Math.min(LENGTH - 1, index))];
    box?.focus();
    box?.select();
  };

  // A new error from the server: shake, show the message and (for codes) start again from the
  // first box. Adjusted while rendering, once per error object.
  const errorToken = error?.token;
  const errorMessage = error?.message;
  const [seenError, setSeenError] = useState<unknown>(undefined);
  if (errorToken && errorMessage && errorToken !== seenError) {
    setSeenError(errorToken);
    setShownError(errorMessage);
    setShaking(true);
    if (clearOnError) setDigits(emptyDigits(LENGTH));
  }
  useEffect(() => {
    if (!errorToken || !clearOnError) return;
    // Wait for the boxes to be enabled again after the submit.
    const timer = window.setTimeout(() => focusBox(0), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per new error
  }, [errorToken, clearOnError]);

  // All digits in: submit once (the hidden field already holds the code).
  useEffect(() => {
    if (!complete) {
      submitted.current = false;
      return;
    }
    if (submitted.current) return;
    submitted.current = true;
    boxes.current[0]?.form?.requestSubmit();
  }, [complete]);

  // WebOTP: ask the browser for the code from the SMS; aborted when the form goes away.
  useEffect(() => {
    if (!webOtp || typeof window === "undefined" || !("OTPCredential" in window)) return;
    const controller = new AbortController();
    navigator.credentials
      .get({ otp: { transport: ["sms"] }, signal: controller.signal } as CredentialRequestOptions)
      .then((credential) => {
        const received = digitsOf((credential as OtpCredential | null)?.code ?? "").slice(0, LENGTH);
        if (received.length !== LENGTH) return;
        setShownError(null);
        setDigits(received.split(""));
      })
      .catch(() => {
        // Aborted, refused by the person, or no SMS in time: they type the code instead.
      });
    return () => controller.abort();
  }, [webOtp, LENGTH]);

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
    // Autofill (e.g. a saved number "+98 912…") arrives whole in one box.
    const typed = normalizePaste && digitsOf(raw).length > 2 ? normalizePaste(raw) : digitsOf(raw);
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
    const raw = event.clipboardData.getData("text");
    fill(index, normalizePaste ? normalizePaste(raw) : digitsOf(raw).slice(0, LENGTH));
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={code} />
      <div
        dir="ltr"
        data-testid={testId}
        className={cn("flex justify-center", compact ? "gap-1" : "gap-1.5 sm:gap-3", shaking && "otp-shake")}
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
            autoComplete={index === 0 ? autoComplete : "off"}
            autoFocus={autoFocus && index === 0}
            readOnly={pending}
            value={digit}
            onChange={(e) => onChange(index, e.target.value)}
            onKeyDown={(e) => onKeyDown(index, e)}
            onPaste={(e) => onPaste(index, e)}
            onFocus={(e) => e.target.select()}
            className={cn(
              "rounded-xl border-2 border-input bg-background text-center font-mono font-bold outline-none transition-colors",
              compact
                ? "h-12 min-w-0 max-w-10 flex-1 rounded-lg px-0 text-lg sm:h-14 sm:text-xl"
                : "h-14 w-12 text-xl sm:h-16 sm:w-14",
              groupStarts.has(index) && "ms-1.5 sm:ms-2.5",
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

