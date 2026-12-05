import { getTranslations } from "next-intl/server";
import { Field } from "@/components/admin/admin-ui";
import { AutoEnglishInput } from "@/components/admin/auto-english";
import { moneyInputValue } from "@/components/admin/catalog-fields";
import { Input } from "@/components/ui/input";
import type { DisplayUnit } from "@/lib/money";

export interface VariantValues {
  id: string;
  sku: string;
  price: bigint;
  compareAtPrice: bigint | null;
  colorHex: string | null;
  isActive: boolean;
  isDefault: boolean;
  translations: { locale: string; modelName: string | null; colorName: string | null }[];
}

/**
 * Model, colour, prices and stock of one variant (a "version" of a product
 * the customer picks on its page), for the add and edit forms.
 */
export async function VariantFields({
  idPrefix,
  values,
  unit,
  canPrice,
  canStock,
  stock,
  namePrefix = "",
}: {
  idPrefix: string;
  /** Prefixes every field name, so several new versions fit in one form (new product). */
  namePrefix?: string;
  values?: VariantValues;
  unit: DisplayUnit;
  canPrice: boolean;
  canStock: boolean;
  stock?: number;
}) {
  const t = await getTranslations("AdminCatalog");
  const unitLabel = t(`units.${unit}`);
  const fa = values?.translations.find((x) => x.locale === "fa");
  const en = values?.translations.find((x) => x.locale === "en");
  const id = (name: string) => `${idPrefix}-${name}`;
  const n = (name: string) => `${namePrefix}${name}`;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t("fields.model")} htmlFor={id("modelFa")} hint={t("fields.modelHint")}>
          <Input id={id("modelFa")} name={n("modelFa")} defaultValue={fa?.modelName ?? ""} maxLength={100} dir="rtl" />
        </Field>
        <Field label={t("fields.modelEn")} htmlFor={id("modelEn")}>
          <AutoEnglishInput sourceId={id("modelFa")} id={id("modelEn")} name={n("modelEn")} defaultValue={en?.modelName ?? ""} maxLength={100} />
        </Field>
        <Field label={t("fields.color")} htmlFor={id("colorFa")} hint={t("fields.colorHint")}>
          <Input id={id("colorFa")} name={n("colorFa")} defaultValue={fa?.colorName ?? ""} maxLength={60} dir="rtl" />
        </Field>
        <Field label={t("fields.colorEn")} htmlFor={id("colorEn")}>
          <AutoEnglishInput sourceId={id("colorFa")} id={id("colorEn")} name={n("colorEn")} defaultValue={en?.colorName ?? ""} maxLength={60} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name={n("useColor")} defaultChecked={!!values?.colorHex} className="size-4" />
          {t("fields.colorSwatch")}
        </label>
        <input type="color" name={n("colorHex")} defaultValue={values?.colorHex ?? "#000000"} aria-label={t("fields.colorSwatch")} className="h-9 w-14 cursor-pointer rounded border bg-background" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {canPrice ? (
          <>
            <Field label={t("fields.priceBeforeIn", { unit: unitLabel })} htmlFor={id("priceBefore")}>
              <Input id={id("priceBefore")} name={n("priceBefore")} inputMode="decimal" dir="ltr" defaultValue={values ? moneyInputValue(values.compareAtPrice ?? values.price, unit) : ""} />
            </Field>
            <Field label={t("fields.priceAfterIn", { unit: unitLabel })} htmlFor={id("priceAfter")} hint={t("fields.priceAfterHint")}>
              <Input id={id("priceAfter")} name={n("priceAfter")} inputMode="decimal" dir="ltr" defaultValue={values?.compareAtPrice ? moneyInputValue(values.price, unit) : ""} />
            </Field>
          </>
        ) : null}
        {canStock ? (
          <Field label={t("fields.stock")} htmlFor={id("stock")} hint={t("fields.stockHint")}>
            <Input id={id("stock")} name={n("stock")} inputMode="numeric" dir="ltr" defaultValue={stock === undefined ? "" : String(stock)} />
          </Field>
        ) : null}
        {values ? null : (
          <Field label={t("fields.sku")} htmlFor={id("sku")} hint={t("fields.skuAutoHint")}>
            <Input id={id("sku")} name={n("sku")} dir="ltr" maxLength={64} spellCheck={false} />
          </Field>
        )}
      </div>
    </div>
  );
}
