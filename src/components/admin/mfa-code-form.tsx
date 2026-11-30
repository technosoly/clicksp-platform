"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormError } from "@/components/auth/form-error";
import { OtpInput } from "@/components/auth/otp-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminMfaAction, type FormState } from "@/modules/identity/api/admin-actions";

/**
 * Sign-in code: six boxes for the authenticator app code (submits by itself),
 * or one field for a backup code when the phone is not at hand.
 * `next`: admin path to return to after a step-up check (validated again on the server).
 */
export function MfaCodeForm({ next }: { next?: string }) {
  const t = useTranslations("AdminAuth");
  const tOtp = useTranslations("OtpInput");
  const locale = useLocale();
  const [state, action] = useActionState<FormState, FormData>(adminMfaAction, undefined);
  const [backup, setBackup] = useState<{ since: FormState } | null>(null);

  const message = state?.error ? (state.error === "invalid_code" ? tOtp("wrongCode") : t(`errors.${state.error}`)) : undefined;

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {backup ? (
        <>
          {/* Only errors from a backup-code attempt, not the one that came before switching. */}
          <FormError message={state !== backup.since ? message : undefined} />
          <div className="space-y-2">
            <Label htmlFor="backup-code">{t("backupCode")}</Label>
            <Input
              id="backup-code"
              name="code"
              inputMode="text"
              autoComplete="off"
              autoFocus
              required
              dir="ltr"
              maxLength={20}
              className="text-center text-lg tracking-widest"
            />
          </div>
          <SubmitButton label={t("verify")} pendingLabel={t("verifying")} testId="admin-mfa-submit" />
          <Button type="button" variant="link" className="w-full" onClick={() => setBackup(null)} data-testid="use-app-code">
            {t("useAppCode")}
          </Button>
        </>
      ) : (
        <>
          <div className="space-y-3">
            <Label htmlFor="code" className="block text-center">
              {t("mfaCode")}
            </Label>
            <OtpInput id="code" error={message ? { message, token: state } : undefined} />
          </div>
          <Button type="button" variant="link" className="w-full" onClick={() => setBackup({ since: state })} data-testid="use-backup-code">
            {t("useBackupCode")}
          </Button>
        </>
      )}
    </form>
  );
}
