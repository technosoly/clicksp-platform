import { getTranslations } from "next-intl/server";
import { Field, selectClass } from "@/components/admin/admin-ui";
import { Input } from "@/components/ui/input";
import { formatMoney, type DisplayUnit } from "@/lib/money";
import { AutoEnglishInput } from "./auto-english";

/** Form pieces shared by the catalog screens (server components). */

type Names = Partial<Record<"fa" | "en", { name: string; slug: string } | undefined>>;

/** Persian (required) and English (optional) name with optional slugs. */
export async function NameFields({ names, idPrefix = "" }: { names?: Names; idPrefix?: string }) {
  const t = await getTranslations("AdminCatalog");
  const id = (name: string) => `${idPrefix}${name}`;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <fieldset className="space-y-3 rounded-lg border p-3" lang="fa" dir="rtl">
        <legend className="px-1 text-sm font-semibold">{t("persian")}</legend>
        <Field label={t("fields.name")} htmlFor={id("faName")}>
          <Input id={id("faName")} name="faName" defaultValue={names?.fa?.name ?? ""} required maxLength={150} />
        </Field>
        <Field label={t("fields.slug")} htmlFor={id("faSlug")} hint={t("fields.slugHint")}>
          <Input id={id("faSlug")} name="faSlug" defaultValue={names?.fa?.slug ?? ""} maxLength={150} />
        </Field>
      </fieldset>
      <fieldset className="space-y-3 rounded-lg border p-3" lang="en" dir="ltr">
        <legend className="px-1 text-sm font-semibold">{t("english")}</legend>
        <Field label={t("fields.nameEn")} htmlFor={id("enName")} hint={t("fields.optionalEn")}>
          <Input id={id("enName")} name="enName" defaultValue={names?.en?.name ?? ""} maxLength={150} />
        </Field>
        <Field label={t("fields.slug")} htmlFor={id("enSlug")} hint={t("fields.slugHint")}>
          <Input id={id("enSlug")} name="enSlug" defaultValue={names?.en?.slug ?? ""} maxLength={150} />
        </Field>
      </fieldset>
    </div>
  );
}

export interface CategoryOption {
  id: string;
  depth: number;
  isActive: boolean;
  names: Names;
}

/** A category's label in the current language (Persian when English is missing). */
export function categoryName(category: { names: Names }, locale: string): string {
  return (locale === "en" ? category.names.en?.name : undefined) ?? category.names.fa?.name ?? "";
}

/** <option>s for a category <select>, indented by depth. */
export function CategoryOptions({ categories, locale, inactiveLabel }: { categories: CategoryOption[]; locale: string; inactiveLabel: string }) {
  return (
    <>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {`${"  ".repeat(c.depth)}${c.depth > 0 ? "› " : ""}${categoryName(c, locale)}${c.isActive ? "" : ` (${inactiveLabel})`}`}
        </option>
      ))}
    </>
  );
}

/** A Rial amount in the store's display unit, in the page language. */
export function money(amount: bigint, locale: string, unit: DisplayUnit): string {
  return formatMoney(amount, { locale: locale === "en" ? "en" : "fa", unit });
}

/** The value to put in a price input (display unit, no grouping, ASCII digits). */
export function moneyInputValue(amount: bigint | null, unit: DisplayUnit): string {
  if (amount === null || amount === 0n) return "";
  return formatMoney(amount, { locale: "en", unit, digits: "en", label: false }).replace(/,/g, "");
}

interface ProductFieldValues {
  translations: { locale: string; title: string; slug: string; shortDescription: string | null }[];
  primaryCategoryId: string | null;
  categoryIds: string[];
  warrantyMonths: number | null;
}

/**
 * Tick boxes for every category, indented as a tree. A product can be in
 * several categories (e.g. an oil both under "Yamaha" and "Consumables");
 * the first ticked one is its main category.
 */
export function CategoryChecklist({
  categories,
  selected,
  locale,
  idPrefix = "cat",
  inactiveLabel,
}: {
  categories: CategoryOption[];
  selected: readonly string[];
  locale: string;
  idPrefix?: string;
  inactiveLabel: string;
}) {
  const ticked = new Set(selected);
  return (
    <div className="grid max-h-64 gap-x-4 gap-y-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2" role="group">
      {categories.map((c) => (
        <label key={c.id} htmlFor={`${idPrefix}-${c.id}`} className="flex min-h-8 items-center gap-2 text-sm" style={{ paddingInlineStart: `${c.depth * 1}rem` }}>
          <input id={`${idPrefix}-${c.id}`} type="checkbox" name="categoryIds" value={c.id} defaultChecked={ticked.has(c.id)} className="size-4 accent-brand-orange" />
          <span className={c.depth === 0 ? "font-medium" : undefined}>{categoryName(c, locale)}</span>
          {c.isActive ? null : <span className="text-xs text-muted-foreground">({inactiveLabel})</span>}
        </label>
      ))}
    </div>
  );
}

/** Names (English filled in from Persian), categories, descriptions and warranty (new and edit product forms). */
export async function ProductDetailsFields({ values, categories, locale }: { values?: ProductFieldValues; categories: CategoryOption[]; locale: string }) {
  const t = await getTranslations("AdminCatalog");
  const fa = values?.translations.find((x) => x.locale === "fa");
  const en = values?.translations.find((x) => x.locale === "en");
  // Main category first, so it stays the main one when the form is saved.
  const selected = values ? [...new Set([values.primaryCategoryId, ...values.categoryIds].filter((v): v is string => !!v))] : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t("fields.title")} htmlFor="faTitle">
          <Input id="faTitle" name="faTitle" defaultValue={fa?.title ?? ""} required maxLength={250} dir="rtl" lang="fa" />
        </Field>
        <Field label={t("fields.titleEn")} htmlFor="enTitle" hint={t("fields.autoEnHint")}>
          <AutoEnglishInput sourceId="faTitle" id="enTitle" name="enTitle" defaultValue={en?.title ?? ""} maxLength={250} />
        </Field>
      </div>
      {values?.primaryCategoryId ? <input type="hidden" name="currentPrimaryCategoryId" value={values.primaryCategoryId} /> : null}
      <Field label={t("fields.categories")} htmlFor={`cat-${categories[0]?.id ?? "none"}`} hint={t("fields.categoriesHint")}>
        {categories.length === 0 ? <p className="text-sm text-muted-foreground">{t("noCategories")}</p> : <CategoryChecklist categories={categories} selected={selected} locale={locale} inactiveLabel={t("inactive")} />}
      </Field>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">{t("moreDetails")}</summary>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <Field label={t("fields.short")} htmlFor="faShort">
            <textarea id="faShort" name="faShort" defaultValue={fa?.shortDescription ?? ""} maxLength={1000} rows={3} dir="rtl" className="w-full rounded-md border border-input bg-background p-2 text-base" />
          </Field>
          <Field label={t("fields.shortEn")} htmlFor="enShort">
            <textarea id="enShort" name="enShort" defaultValue={en?.shortDescription ?? ""} maxLength={1000} rows={3} dir="ltr" className="w-full rounded-md border border-input bg-background p-2 text-base" />
          </Field>
          <Field label={t("fields.slug")} htmlFor="faSlug" hint={t("fields.slugHint")}>
            <Input id="faSlug" name="faSlug" defaultValue={fa?.slug ?? ""} maxLength={150} />
          </Field>
          <Field label={t("fields.slugEn")} htmlFor="enSlug" hint={t("fields.slugHint")}>
            <Input id="enSlug" name="enSlug" defaultValue={en?.slug ?? ""} maxLength={150} dir="ltr" />
          </Field>
          <Field label={t("fields.warranty")} htmlFor="warrantyMonths" hint={t("fields.warrantyHint")}>
            <Input id="warrantyMonths" name="warrantyMonths" inputMode="numeric" dir="ltr" defaultValue={values?.warrantyMonths?.toString() ?? ""} />
          </Field>
        </div>
      </details>
    </div>
  );
}
