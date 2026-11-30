"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accountProfileAction, type ProfileFormState } from "@/modules/sales/api/account-actions";
import { cn } from "@/lib/utils/cn";

export interface ProfileInitial {
  firstName: string;
  lastName: string;
  gender: "female" | "male" | null;
  mobile: string;
  address: { provinceCode: string; city: string; addressLine: string; plaque: string; unit: string; postalCode: string } | null;
}

function SaveButton({ pending }: { pending: boolean }) {
  const t = useTranslations("AccountPanel.profile");
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 sm:w-auto font-semibold text-primary-foreground shadow-md shadow-brand-orange/20 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-70 active:scale-95"
      data-testid="account-profile-save"
    >
      {pending ? (
        <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {pending ? t("saving") : t("save")}
    </button>
  );
}

/** A small brand-orange star after the label of a required field. */
function Req({ children, htmlFor }: { children: ReactNode; htmlFor: string }) {
  return (
    <Label htmlFor={htmlFor}>
      {children}
      <span aria-hidden="true" className="ms-1 align-top text-xs font-bold text-brand-orange">
        *
      </span>
    </Label>
  );
}

const REQUIRED = ["firstName", "lastName", "provinceCode", "city", "addressLine"] as const;
type Required = (typeof REQUIRED)[number];

/** «User information»: name, read-only mobile number, gender and delivery address, saved together. */
export function ProfileForm({ initial, provinces }: { initial: ProfileInitial; provinces: { code: string; name: string }[] }) {
  const t = useTranslations("AccountPanel.profile");
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(accountProfileAction, {});
  // Required fields left empty on the last submit (checked in the browser first; the server checks again).
  const [missing, setMissing] = useState<Required[]>([]);
  const [tries, setTries] = useState(0);
  const bad = (name: Required) => (missing.includes(name) ? { "aria-invalid": true as const, className: "border-destructive ring-1 ring-destructive/30" } : {});
  const a = initial.address;
  const field = "space-y-1.5";
  return (
    <form
      // Submitted by hand so React does not reset the fields: after an error the customer keeps what they typed.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const empty = REQUIRED.filter((k) => !String(data.get(k) ?? "").trim());
        setMissing(empty);
        if (empty.length > 0) {
          setTries((n) => n + 1);
          e.currentTarget.querySelector<HTMLElement>(`[name="${empty[0]}"]`)?.focus();
          return;
        }
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
      data-testid="account-profile"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={field}>
          <Req htmlFor="firstName">{t("firstName")}</Req>
          <Input id="firstName" name="firstName" required maxLength={80} autoComplete="given-name" defaultValue={initial.firstName} {...bad("firstName")} />
        </div>
        <div className={field}>
          <Req htmlFor="lastName">{t("lastName")}</Req>
          <Input id="lastName" name="lastName" required maxLength={80} autoComplete="family-name" defaultValue={initial.lastName} {...bad("lastName")} />
        </div>
        <div className={field}>
          <Label htmlFor="mobile">{t("mobile")}</Label>
          <div className="relative">
            <Input id="mobile" value={initial.mobile} readOnly disabled dir="ltr" className="bg-muted pe-10 text-end" aria-describedby="mobile-locked" data-testid="account-mobile" />
            <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 end-3 size-4 -translate-y-1/2 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          </div>
          <p id="mobile-locked" className="text-xs text-muted-foreground">
            {t("mobileLocked")}
          </p>
        </div>
        <fieldset className={field}>
          <legend className="mb-1.5 text-sm font-medium">{t("gender")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["female", "male"] as const).map((g) => (
              <label key={g} className="cursor-pointer">
                <input type="radio" name="gender" value={g} defaultChecked={initial.gender === g} className="peer sr-only" />
                <span className="flex min-h-10 items-center justify-center rounded-xl border bg-background text-sm font-medium transition duration-200 hover:border-brand-orange/60 peer-checked:border-brand-orange peer-checked:bg-brand-orange/10 peer-checked:text-brand-orange-strong peer-focus-visible:outline-2 peer-focus-visible:outline-brand-orange active:scale-95">
                  {t(g)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="min-w-0 space-y-4 rounded-2xl border border-dashed p-3 sm:p-4">
        <legend className="px-2 font-semibold">{t("addressTitle")}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={field}>
            <Req htmlFor="provinceCode">{t("province")}</Req>
            <select
              id="provinceCode"
              name="provinceCode"
              required
              defaultValue={a?.provinceCode ?? ""}
              aria-invalid={missing.includes("provinceCode") || undefined}
              className={cn("h-10 w-full rounded-md border border-input bg-background px-3 text-sm", missing.includes("provinceCode") && "border-destructive ring-1 ring-destructive/30")}
            >
              <option value="">{t("chooseProvince")}</option>
              {provinces.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className={field}>
            <Req htmlFor="city">{t("city")}</Req>
            <Input id="city" name="city" required maxLength={100} autoComplete="address-level2" defaultValue={a?.city ?? ""} {...bad("city")} />
          </div>
        </div>
        <div className={field}>
          <Req htmlFor="addressLine">{t("addressLine")}</Req>
          <textarea
            id="addressLine"
            name="addressLine"
            required
            maxLength={500}
            rows={2}
            autoComplete="street-address"
            defaultValue={a?.addressLine ?? ""}
            aria-invalid={missing.includes("addressLine") || undefined}
            className={cn("w-full rounded-md border border-input bg-background px-3 py-2 text-sm", missing.includes("addressLine") && "border-destructive ring-1 ring-destructive/30")}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className={field}>
            <Label htmlFor="plaque">{t("plaque")}</Label>
            <Input id="plaque" name="plaque" maxLength={20} defaultValue={a?.plaque ?? ""} />
          </div>
          <div className={field}>
            <Label htmlFor="unit">{t("unit")}</Label>
            <Input id="unit" name="unit" maxLength={20} defaultValue={a?.unit ?? ""} />
          </div>
          <div className={`${field} col-span-2 sm:col-span-1`}>
            <Label htmlFor="postalCode">{t("postalCode")}</Label>
            <Input id="postalCode" name="postalCode" dir="ltr" inputMode="numeric" maxLength={12} autoComplete="postal-code" defaultValue={a?.postalCode ?? ""} />
          </div>
        </div>
      </fieldset>

      <p className="text-xs text-muted-foreground">
        <span aria-hidden="true" className="me-1 font-bold text-brand-orange">
          *
        </span>
        {t("requiredNote")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SaveButton pending={pending} />
        {missing.length > 0 ? (
          <p key={`missing-${tries}`} role="alert" className="account-panel-in rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="account-profile-result">
            {t("errors.required")}
          </p>
        ) : state.status ? (
          <p
            key={state.at}
            role={state.status === "error" ? "alert" : "status"}
            className={cn("account-panel-in rounded-lg px-3 py-2 text-sm", state.status === "error" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success")}
            data-testid="account-profile-result"
          >
            {state.status === "saved" ? t("saved") : t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : t("errors.unexpected")}
          </p>
        ) : null}
      </div>
    </form>
  );
}
