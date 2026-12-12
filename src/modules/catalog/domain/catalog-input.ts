/**
 * Catalog admin input rules (Phase 6): slugs, bilingual names, category,
 * brand, product, variant, price and part-number input. Pure, no I/O.
 * Error messages are translation keys under AdminCatalog.errors.
 */
import { z } from "zod";
import { MoneyError, parseMoneyInput, type DisplayUnit, type Rial } from "@/lib/money";
import { cleanText, namesSchema, requiredText, slugInput, SLUG_PATTERN, slugify, type LocalizedName } from "@/lib/i18n/names";
import { normalizeForSearch, normalizeForStorage, normalizeIdentifier, toEnDigits } from "@/lib/persian-text";
import { DESCRIPTION_MAX, sanitizeDescription } from "@/lib/rich-text";
import { translateFaToEn } from "@/lib/translate/fa-to-en";

export { slugify, SLUG_PATTERN, type LocalizedName };

const optionalUuid = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.uuid(message).nullable());

const checkbox = z.union([z.boolean(), z.string()]).transform((v) => v === true || v === "on" || v === "true");

const sortOrder = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === "string" ? toEnDigits(v).trim() : String(v)))
  .transform((v) => (v === "" ? 0 : Number(v)))
  .pipe(z.number().int("invalid_sort").min(0, "invalid_sort").max(100_000, "invalid_sort"));



export const categoryInputSchema = z
  .object({
    parentId: optionalUuid("invalid_parent"),
    isVehicleSystem: checkbox,
    isActive: checkbox,
    sortOrder,
  })
  .and(z.object({ faName: z.string(), faSlug: z.string(), enName: z.string(), enSlug: z.string() }))
  .transform((v, ctx) => {
    const names = namesSchema.safeParse(v);
    if (!names.success) {
      ctx.addIssue({ code: "custom", message: names.error.issues[0]?.message ?? "invalid" });
      return z.NEVER;
    }
    return { parentId: v.parentId, isVehicleSystem: v.isVehicleSystem, isActive: v.isActive, sortOrder: v.sortOrder, names: names.data };
  });
export type CategoryInput = z.input<typeof categoryInputSchema>;
export type CategoryData = z.output<typeof categoryInputSchema>;

// ---------------------------------------------------------------------------
// Sub-categories (brand, model)
// ---------------------------------------------------------------------------

export const SUBCATEGORY_KINDS = ["brand", "model"] as const;
export type SubcategoryKindKey = (typeof SUBCATEGORY_KINDS)[number];

/** At most this many sub-categories on one product. */
export const MAX_PRODUCT_SUBCATEGORIES = 50;

export interface SubcategoryName {
  locale: "fa" | "en";
  name: string;
  searchName: string;
}

/** A brand or model: Persian name required, English optional (shown in English, else the Persian one). */
export const subcategoryInputSchema = z
  .object({
    kind: z.enum(SUBCATEGORY_KINDS, "invalid_kind"),
    faName: requiredText(100, "fa_name_required"),
    enName: cleanText(100, "invalid_name").optional().default(""),
    isActive: checkbox,
    sortOrder,
  })
  .transform((v) => {
    const names: SubcategoryName[] = [{ locale: "fa", name: v.faName, searchName: normalizeForSearch(v.faName) }];
    if (v.enName) names.push({ locale: "en", name: v.enName, searchName: normalizeForSearch(v.enName) });
    return { kind: v.kind, isActive: v.isActive, sortOrder: v.sortOrder, names };
  });
export type SubcategoryInput = z.input<typeof subcategoryInputSchema>;
export type SubcategoryData = z.output<typeof subcategoryInputSchema>;

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export interface LocalizedProductText {
  locale: "fa" | "en";
  title: string;
  slug: string;
  shortDescription: string | null;
  searchTitle: string;
}

const optionalInt = (min: number, max: number, message: string) =>
  z
    .union([z.number(), z.string()])
    .transform((v) => (typeof v === "string" ? toEnDigits(v).trim() : String(v)))
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int(message).min(min, message).max(max, message).nullable());

/** The product description: rewritten into the safe markup of src/lib/rich-text (sizes, points, emojis; never HTML). */
const descriptionText = z
  .string()
  .transform((v) => sanitizeDescription(v.replace(/\r\n?/g, "\n").split("\n").map((line) => normalizeForStorage(line)).join("\n")))
  .pipe(z.string().max(DESCRIPTION_MAX, "invalid_short"));

const productDetailsObject = z
  .object({
    faTitle: requiredText(250, "fa_title_required"),
    faSlug: slugInput.optional().default(""),
    faShort: descriptionText.optional().default(""),
    enTitle: cleanText(250, "invalid_title").optional().default(""),
    enSlug: slugInput.optional().default(""),
    enShort: descriptionText.optional().default(""),
    /** Optional: the first ticked category is the main one when it's left out. */
    primaryCategoryId: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .pipe(z.uuid("category_required").nullable()),
    categoryIds: z.array(z.uuid("invalid_category")).max(20, "invalid_category"),
    /** Brand and model tags; left out = keep the product's current ones. */
    subcategoryIds: z.array(z.uuid("invalid_subcategory")).max(MAX_PRODUCT_SUBCATEGORIES, "invalid_subcategory").optional(),
    warrantyMonths: optionalInt(0, 240, "invalid_warranty").optional().default(null),
  });

/** Builds the checked details; `requireCategory` false only for the import, which may leave a product uncategorized. */
const finishProductDetails =
  (requireCategory: boolean) =>
  (v: z.output<typeof productDetailsObject>, ctx: z.RefinementCtx) => {
    // The English name is translated from the Persian one when left empty; admins correct it by hand.
    const enTitle = v.enTitle || translateFaToEn(v.faTitle).slice(0, 250);
    const texts: LocalizedProductText[] = [
      { locale: "fa", title: v.faTitle, slug: v.faSlug || slugify(v.faTitle), shortDescription: v.faShort || null, searchTitle: normalizeForSearch(v.faTitle) },
    ];
    if (enTitle) {
      texts.push({ locale: "en", title: enTitle, slug: v.enSlug || slugify(enTitle), shortDescription: v.enShort || null, searchTitle: normalizeForSearch(enTitle) });
    }
    if (texts.some((t) => t.slug === "" || !SLUG_PATTERN.test(t.slug))) {
      ctx.addIssue({ code: "custom", message: "invalid_slug" });
      return z.NEVER;
    }
    const categoryIds = [...new Set([...(v.primaryCategoryId ? [v.primaryCategoryId] : []), ...v.categoryIds])];
    const primaryCategoryId = categoryIds[0] ?? null;
    if (!primaryCategoryId && requireCategory) {
      ctx.addIssue({ code: "custom", message: "category_required" });
      return z.NEVER;
    }
    const subcategoryIds = v.subcategoryIds ? [...new Set(v.subcategoryIds)] : null;
    return { texts, primaryCategoryId, categoryIds, subcategoryIds, warrantyMonths: v.warrantyMonths };
  };

export const productDetailsSchema = productDetailsObject.transform(finishProductDetails(true));
/** Same as productDetailsSchema, but a product without any category is allowed (bulk import; the admin picks one later). */
export const uncategorizedProductDetailsSchema = productDetailsObject.transform(finishProductDetails(false));
export type ProductDetailsInput = z.input<typeof productDetailsSchema>;
export type ProductDetails = z.output<typeof uncategorizedProductDetailsSchema>;

/** SKU as typed and its lookup form (matches product_variants_sku_normalized_format). */
export const skuSchema = z
  .string()
  .transform((v) => normalizeForStorage(toEnDigits(v)))
  .pipe(z.string().min(1, "sku_required").max(64, "invalid_sku"))
  .transform((sku, ctx) => {
    const normalized = normalizeIdentifier(sku);
    if (normalized === "" || normalized.length > 64 || /[\s\-_./]/.test(normalized)) {
      ctx.addIssue({ code: "custom", message: "invalid_sku" });
      return z.NEVER;
    }
    return { sku, skuNormalized: normalized };
  });

const optionText = (max: number) =>
  z
    .string()
    .optional()
    .default("")
    .transform((v) => normalizeForStorage(v).replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, "invalid_option"));

/**
 * The model and colour a customer picks for a variant. English names are
 * translated from the Persian ones when left empty. A variant may have only a
 * model or only a colour.
 */
export const variantOptionsSchema = z
  .object({
    modelFa: optionText(100),
    modelEn: optionText(100),
    colorFa: optionText(60),
    colorEn: optionText(60),
    colorHex: z
      .string()
      .optional()
      .default("")
      .transform((v) => v.trim().toLowerCase())
      .pipe(z.union([z.literal(""), z.string().regex(/^#[0-9a-f]{6}$/, "invalid_color")])),
  })
  .transform((v) => {
    const modelEn = v.modelFa ? v.modelEn || translateFaToEn(v.modelFa).slice(0, 100) : "";
    const colorEn = v.colorFa ? v.colorEn || translateFaToEn(v.colorFa).slice(0, 60) : "";
    return {
      colorHex: v.colorFa && v.colorHex ? v.colorHex : null,
      names: {
        fa: { modelName: v.modelFa || null, colorName: v.colorFa || null },
        en: { modelName: modelEn || null, colorName: colorEn || null },
      },
    };
  });
export type VariantOptionsInput = z.input<typeof variantOptionsSchema>;
export type VariantOptions = z.output<typeof variantOptionsSchema>;

/** Stock on hand typed by an admin (a whole number, 0 to 1,000,000). */
export const stockSchema = z
  .string()
  .transform((v) => toEnDigits(v).replace(/[,٬\s]/g, "").trim())
  .pipe(z.string().regex(/^\d{1,7}$/, "invalid_stock"))
  .transform(Number)
  .pipe(z.number().int().min(0, "invalid_stock").max(1_000_000, "invalid_stock"));

/** Prices typed in the store's display unit, stored as integer Rial. */
export interface PriceChange {
  price: Rial;
  compareAtPrice: Rial | null;
}

const MAX_PRICE_RIAL = 10n ** 15n;

function parsePrice(input: string, unit: DisplayUnit): Rial | "invalid" {
  try {
    const value = parseMoneyInput(input, unit);
    return value < 0n || value > MAX_PRICE_RIAL ? "invalid" : value;
  } catch (error) {
    if (error instanceof MoneyError) return "invalid";
    throw error;
  }
}

/**
 * "Price before discount" and "price after discount" as the admin screens
 * ask for them, as a price form: with only one of them filled, that is the
 * price and there is no discount.
 */
export function beforeAfterPrices(input: { priceBefore: string; priceAfter: string }): { price: string; compareAtPrice: string } {
  const before = input.priceBefore.trim();
  const after = input.priceAfter.trim();
  if (before && after) return { price: after, compareAtPrice: before };
  return { price: after || before, compareAtPrice: "" };
}

/** Parses a price form: price required (> 0), compare-at optional and above the price. */
export function parsePriceChange(input: { price: string; compareAtPrice: string }, unit: DisplayUnit): PriceChange | { error: string } {
  const price = parsePrice(input.price, unit);
  if (price === "invalid" || price === 0n) return { error: "invalid_price" };
  if (input.compareAtPrice.trim() === "") return { price, compareAtPrice: null };
  const compareAtPrice = parsePrice(input.compareAtPrice, unit);
  if (compareAtPrice === "invalid" || compareAtPrice <= price) return { error: "invalid_compare_at" };
  return { price, compareAtPrice };
}

export const IDENTIFIER_TYPES = ["oem", "manufacturer_pn", "alternative_pn", "superseded_pn", "barcode"] as const;
export type IdentifierTypeKey = (typeof IDENTIFIER_TYPES)[number];

export const identifierInputSchema = z
  .object({
    type: z.enum(IDENTIFIER_TYPES, "invalid_identifier_type"),
    value: z
      .string()
      .transform((v) => normalizeForStorage(toEnDigits(v)))
      .pipe(z.string().min(1, "invalid_identifier").max(100, "invalid_identifier")),
  })
  .transform((v, ctx) => {
    const normalizedValue = normalizeIdentifier(v.value);
    // Matches product_identifiers_normalized_format: no separators left, at most 100 characters.
    if (normalizedValue === "" || normalizedValue.length > 100 || /[\s\-_./]/.test(normalizedValue)) {
      ctx.addIssue({ code: "custom", message: "invalid_identifier" });
      return z.NEVER;
    }
    if (v.type === "barcode" && !/^\d{8,14}$/.test(normalizedValue)) {
      ctx.addIssue({ code: "custom", message: "invalid_barcode" });
      return z.NEVER;
    }
    return { ...v, brandId: null, normalizedValue };
  });
export type IdentifierInput = z.input<typeof identifierInputSchema>;

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;
export type ProductStatusKey = (typeof PRODUCT_STATUSES)[number];

/**
 * What a product needs before it can be shown to customers: a Persian title
 * (always there), an active default variant and a price above zero.
 */
export function publishProblems(product: { variants: { isDefault: boolean; isActive: boolean; price: bigint }[] }): string[] {
  const problems: string[] = [];
  const main = product.variants.find((v) => v.isDefault);
  if (!main || !main.isActive) problems.push("no_active_variant");
  else if (main.price <= 0n) problems.push("no_price");
  return problems;
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "invalid";
}

/** One extra version (model / colour) typed on the new product form. */
export interface NewVersionInput {
  sku: string;
  options: VariantOptionsInput;
  priceBefore: string;
  priceAfter: string;
  stock: string;
}

/**
 * Checks an extra version of a new product before anything is saved, so a
 * mistake in the third version does not leave a half-made product behind.
 * Returns the error key, or null when the version can be added.
 */
export function newVersionProblem(input: NewVersionInput, unit: DisplayUnit): string | null {
  const options = variantOptionsSchema.safeParse(input.options);
  if (!options.success) return firstIssue(options.error);
  if (!options.data.names.fa.modelName && !options.data.names.fa.colorName) return "option_required";
  if (input.priceBefore.trim() === "" && input.priceAfter.trim() === "") return "invalid_price";
  const price = parsePriceChange(beforeAfterPrices(input), unit);
  if ("error" in price) return price.error;
  if (input.sku.trim() !== "") {
    const sku = skuSchema.safeParse(input.sku);
    if (!sku.success) return firstIssue(sku.error);
  }
  if (input.stock.trim() !== "") {
    const stock = stockSchema.safeParse(input.stock);
    if (!stock.success) return firstIssue(stock.error);
  }
  return null;
}
