"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { OtpInput } from "@/components/auth/otp-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { Label } from "@/components/ui/label";
import { toNationalMobileDigits } from "@/modules/identity/domain/phone";
import { phoneLoginAction, type OtpFormState } from "@/modules/identity/api/customer-actions";

/**
 * Two steps: mobile number, then the SMS code. Both are one-digit boxes; the
 * form sends itself once the 11 digits of the number, then the 6 of the code,
 * are in. On the code step Chrome on Android reads the code from the SMS
 * (WebOTP) and iPhones offer it above the keyboard.
 */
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
        <div className="space-y-3">
          <Label htmlFor="phone" className="block text-center">
            {t("phone")}
          </Label>
          <OtpInput
            id="phone"
            name="phone"
            length={11}
            groups={[4, 3, 4]}
            autoComplete="tel-national"
            clearOnError={false}
            defaultValue={state.phone ? toNationalMobileDigits(state.phone) : ""}
            normalizePaste={toNationalMobileDigits}
            testId="phone-boxes"
            error={error ? { message: error, token: state } : undefined}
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
          {toNationalMobileDigits(state.phone)}
        </span>
      </p>
      <div className="space-y-3">
        <Label htmlFor="code" className="block text-center">
          {t("code")}
        </Label>
        <OtpInput id="code" webOtp error={codeError ? { message: codeError, token: state } : undefined} />
      </div>
    </form>
  );
}
