"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/auth/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/lib/i18n/navigation";
import {
  placeOrderAction,
  type CheckoutState,
} from "@/modules/sales/api/checkout-actions";
import {
  DELIVERY_METHODS,
  type DeliveryMethod,
} from "@/modules/sales/domain/delivery";

export interface CheckoutAddress {
  recipientName: string;
  phone: string;
  provinceCode: string | null;
  city: string;
  addressLine: string;
  plaque: string | null;
  unit: string | null;
  postalCode: string;
}

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60";

/**
 * Recipient, delivery method, address and note. Two delivery methods: sent by
 * carrier (carriage paid on delivery) or collected at the store; both are
 * paid online on the next page. The address is asked for shipping only: the
 * province is chosen from Iran's provinces, the city or town is typed (so no
 * town is ever missing), the postal code is optional and everything else is
 * required. The order is
 * priced on the server when it is placed.
 */
export function CheckoutForm({
  provinces,
  initial,
  accountPhone,
  accountName,
}: {
  provinces: { code: string; name: string }[];
  initial: CheckoutAddress | null;
  accountPhone: string;
  accountName: string;
}) {
  const t = useTranslations("Checkout");
  const d = useTranslations("Delivery");
  const locale = useLocale();
  const [state, action] = useActionState<CheckoutState, FormData>(
    placeOrderAction,
    {},
  );
  const [delivery, setDelivery] = useState<DeliveryMethod>("shipping");
  const shipping = delivery === "shipping";

  return (
    <form
      action={action}
      className="space-y-5"
      noValidate
      data-testid="checkout-form"
    >
      <input type="hidden" name="locale" value={locale} />

      <fieldset
        className="space-y-3 rounded-lg border p-4"
        data-testid="checkout-delivery"
      >
        <legend className="px-1 font-semibold">{d("title")}</legend>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
          {DELIVERY_METHODS.map((m) => (
            <label
              key={m}
              className="flex cursor-pointer items-start gap-3 rounded-lg border-2 border-border bg-card p-3 text-sm transition-colors hover:border-brand-orange/60 hover:bg-brand-orange/5 has-[:checked]:border-brand-orange has-[:checked]:bg-brand-orange/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              data-testid={`checkout-delivery-${m}`}
            >
              <input
                type="radio"
                name="delivery"
                value={m}
                checked={delivery === m}
                onChange={() => setDelivery(m)}
                className="mt-1 accent-brand-orange-strong"
              />
              <span className="flex-1 space-y-0.5">
                <span className="block font-semibold">{d(`methods.${m}`)}</span>
                <span className="block text-muted-foreground">
                  {d(`hints.${m}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <DeliveryNotice method={delivery} />
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 font-semibold">
          {shipping ? t("addressTitle") : t("recipientTitle")}
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="recipientName">
              {shipping ? t("recipientName") : t("pickupName")}
            </Label>
            <Input
              id="recipientName"
              name="recipientName"
              required
              maxLength={160}
              autoComplete="name"
              defaultValue={initial?.recipientName ?? accountName}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="phone">{t("phone")}</Label>
            <Input
              id="phone"
              name="phone"
              required
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              defaultValue={initial?.phone ?? accountPhone}
            />
          </div>
        </div>
        {/* Hidden, not removed, for pickup: what was typed survives switching back. */}
        <div
          className="space-y-3"
          hidden={!shipping}
          data-testid="checkout-address"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="provinceCode">{t("province")}</Label>
              <select
                id="provinceCode"
                name="provinceCode"
                required
                defaultValue={initial?.provinceCode ?? ""}
                className={selectClass}
                data-testid="checkout-province"
              >
                <option value="">{t("chooseProvince")}</option>
                {provinces.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="city">{t("city")}</Label>
              <Input
                id="city"
                name="city"
                required
                maxLength={100}
                autoComplete="address-level2"
                placeholder={t("cityPlaceholder")}
                defaultValue={initial?.city ?? ""}
                data-testid="checkout-city"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="addressLine">{t("addressLine")}</Label>
            <Input
              id="addressLine"
              name="addressLine"
              required
              maxLength={500}
              autoComplete="street-address"
              defaultValue={initial?.addressLine ?? ""}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="plaque">{t("plaque")}</Label>
              <Input
                id="plaque"
                name="plaque"
                required
                maxLength={20}
                defaultValue={initial?.plaque ?? ""}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="unit">{t("unit")}</Label>
              <Input
                id="unit"
                name="unit"
                required
                maxLength={20}
                defaultValue={initial?.unit ?? ""}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="postalCode">{t("postalCode")}</Label>
              <Input
                id="postalCode"
                name="postalCode"
                dir="ltr"
                inputMode="numeric"
                maxLength={12}
                autoComplete="postal-code"
                defaultValue={initial?.postalCode ?? ""}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="saveAddress"
              defaultChecked={initial === null}
              className="accent-brand-orange-strong"
            />
            {t("saveAddress")}
          </label>
        </div>
      </fieldset>

      <div className="space-y-1">
        <Label htmlFor="note">{t("note")}</Label>
        <textarea
          id="note"
          name="note"
          maxLength={1000}
          rows={2}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          data-testid="checkout-error"
        >
          {t.has(`errors.${state.error}`)
            ? t(`errors.${state.error}`)
            : t("errors.unexpected")}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{t("paymentNote")}</p>
      <SubmitButton
        label={t("placeOrder")}
        pendingLabel={t("placing")}
        testId="checkout-submit"
      />
    </form>
  );
}

/** The notice under the chosen delivery method; pickup links to the store's address on the Contact page. */
function DeliveryNotice({ method }: { method: DeliveryMethod }) {
  const d = useTranslations("Delivery");
  return (
    <div
      role="note"
      className="space-y-2 rounded-md border-s-4 border-brand-orange bg-brand-orange/5 px-3 py-2.5 text-sm"
      data-testid="checkout-delivery-notice"
    >
      <p className="font-medium">{d(`notices.${method}`)}</p>
      {method === "pickup" ? (
        <Link
          href="/contact"
          className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange-strong px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-sm transition-[background-color,transform] hover:bg-brand-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97]"
          data-testid="checkout-contact-link"
        >
          {d("contactLink")}
          <span aria-hidden="true" className="rtl:rotate-180">
            →
          </span>
        </Link>
      ) : null}
    </div>
  );
}
