"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/auth/form-error";
import { OtpInput } from "@/components/auth/otp-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { phoneLoginAction, type OtpFormState } from "@/modules/identity/api/customer-actions";

/** Two steps: mobile number, then the SMS code. */
/** `next`: where to go after signing in (checked against an allow-list on the server). */
export function PhoneLoginForm({ next }: { next?: string }) {
  const t = useTranslations("CustomerAuth");
  const locale = useLocale();
  const [state, action] = useActionState<OtpFormState, FormData>(phoneLoginAction, { step: "phone" });
  const tOtp = useTranslations("OtpInput");
  const error = state.error ? t(`errors.${state.error}`) : undefined;
  const codeError = state.error === "invalid_code" ? tOtp("wrongCode") : error;

  if (state.step === "phone") {
    return (
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="intent" value="request" />
        <FormError message={error} />
        <div className="space-y-2">
          <Label htmlFor="phone">{t("phone")}</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="09xxxxxxxxx"
            defaultValue={state.phone ?? ""}
            required
            dir="ltr"
          />
        </div>
        <SubmitButton label={t("sendCode")} pendingLabel={t("sending")} testId="otp-request-submit" />
      </form>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="intent" value="verify" />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <input type="hidden" name="phone" value={state.phone} />
      <p className="text-sm text-muted-foreground">
        {t("codeSent")}{" "}
        <span dir="ltr" className="font-semibold">
          {state.phone}
        </span>
      </p>
      <div className="space-y-3">
        <Label htmlFor="code" className="block text-center">
          {t("code")}
        </Label>
        <OtpInput id="code" error={codeError ? { message: codeError, token: state } : undefined} />
      </div>
    </form>
  );
}
