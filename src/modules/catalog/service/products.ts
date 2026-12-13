import "server-only";
import { db, transaction } from "@/lib/db";
import type { Rial } from "@/lib/money";
import { normalizeForSearch, normalizeIdentifier } from "@/lib/persian-text";
import { recordAudit } from "@/modules/audit/service/audit";
import { POST_DELAY_MS, PRODUCT_PUBLISHED_TOPIC } from "@/modules/channels/domain/channels";
import { enqueueOutboxEvent } from "@/modules/jobs/service/outbox";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { getApprovalTtlHours, getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import {
  beforeAfterPrices,
  firstIssue,
  identifierInputSchema,
  parsePriceChange,
  PRODUCT_STATUSES,
  productDetailsSchema,
  uncategorizedProductDetailsSchema,
  publishProblems,
  skuSchema,
  variantOptionsSchema,
  type IdentifierInput,
  type VariantOptionsInput,
  type PriceChange,
  type ProductDetailsInput,
  type ProductStatusKey,
} from "../domain/catalog-input";
import {
  databaseMessage,
  getCategory,
  getProductDetail,
  getVariant,
  insertIdentifier,
  insertPriceApproval,
  insertProduct,
  insertOptionVariant,
  isUniqueViolation,
  skusTaken,
  setVariantActiveRow,
  softDeleteVariantRow,
  writeVariantOptions,
  listProducts,
  pendingApprovalFor,
  priceHistory,
  productCategoryIds,
  setProductStatusRow,
  softDeleteProductRow,
  setTransactionActor,
  setVariantCostRow,
  setVariantPriceRow,
  updateProductRow,
  type PricePayload,
} from "../repo/catalog-repo";
import { variantsBySku } from "../repo/import-repo";
import { adminId, allowedCategories, allows, IS_UUID } from "./catalog-access";
import { subcategoriesExist } from "./subcategories";

/**
 * Products, variants, prices and part numbers (Phase 6).
 *
 * - product.view / create / update: Store Staff hold them for their
 *   categories; a product is in scope only when all its categories are.
 * - price.update (Business and Super Admin) changes a price directly;
 *   price.update.propose (Store Staff) files a request that runs only after
 *   someone holding price.update approves it (see price-approvals.ts).
 * - product.archive (Business and Super Admin) archives and restores.
 * - product.delete_permanent (Super Admin, fresh two-factor check) deletes an
 *   archived product; orders and ledgers keep their rows (soft delete).
 * - Cost prices are shown only with accounting.view or report.financial.
 * Every price change is recorded in product_prices by a database trigger with
 * the acting user (and the approval, when there was one).
 */

export type ProductResult =
  | { status: "ok"; id: string }
  | { status: "invalid"; field: string }
  | { status: "not_found" }
  | { status: "taken"; field: "slug" | "sku" | "identifier" }
  | { status: "not_publishable"; problems: string[] };

export type PriceResult =
  | { status: "applied" }
  | { status: "proposed"; approvalId: string }
  | { status: "invalid"; field: string }
  | { status: "not_found" }
  | { status: "unchanged" }
  | { status: "pending_exists" };

const COST_VIEW = ["accounting.view", "report.financial"] as const;
const canSeeCost = (actor: Actor) => COST_VIEW.some((k) => actor.permissions.has(k));

function takenField(error: unknown): ProductResult | null {
  if (!isUniqueViolation(error)) return null;
  const text = databaseMessage(error);
  if (text.includes("sku")) return { status: "taken", field: "sku" };
  if (text.includes("identifier") || text.includes("normalized_value")) return { status: "taken", field: "identifier" };
  return { status: "taken", field: "slug" };
}

async function loadScope(actor: Actor, productId: string, permission: string, stepUp = true): Promise<string[] | null> {
  if (!IS_UUID.test(productId)) return null;
  const categoryIds = await productCategoryIds(db(), productId);
  if (!categoryIds) return null;
  await authorize(actor, permission, { type: "product", id: productId, categoryIds }, { stepUp });
  return categoryIds;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listProductsForAdmin(actor: Actor, query: { q?: string; status?: string; categoryId?: string; page?: string | number }) {
  const allowed = await allowedCategories(actor, "product.view");
  const q = (query.q ?? "").slice(0, 100);
  const status = PRODUCT_STATUSES.includes(query.status as ProductStatusKey) ? (query.status as ProductStatusKey) : null;
  const categoryId = query.categoryId && IS_UUID.test(query.categoryId) ? query.categoryId : null;
  const pageNumber = Number(query.page);
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 1000 ? pageNumber : 1;
  const result = await listProducts(db(), {
    search: q ? normalizeForSearch(q) : null,
    skuSearch: q ? normalizeIdentifier(q) || null : null,
    status,
    categoryId,
    allowedCategoryIds: allowed,
    page,
  });
  const rows = result.rows.map((r) => ({
    ...r,
    can: {
      edit: allows(actor, "product.update", r.categoryIds),
      setPrice: allows(actor, "price.update", r.categoryIds),
      proposePrice: allows(actor, "price.update.propose", r.categoryIds),
      archive: allows(actor, "product.archive", r.categoryIds),
      delete: allows(actor, "product.delete_permanent", r.categoryIds),
    },
  }));
  return { ...result, rows, page, canCreate: actor.permissions.has("product.create"), unit: await getDisplayUnit() };
}

export async function getProductForAdmin(actor: Actor, productId: string) {
  const categoryIds = await loadScope(actor, productId, "product.view", false);
  if (!categoryIds) return null;
  const product = await getProductDetail(db(), productId);
  if (!product) return null;
  const now = new Date();
  const showCost = canSeeCost(actor);
  const variants = await Promise.all(
    product.variants.map(async (v) => ({
      ...v,
      costPrice: showCost ? v.costPrice : null,
      history: await priceHistory(db(), v.id, 10),
      pendingApproval: await pendingApprovalFor(db(), v.id, now),
    })),
  );
  return {
    product: { ...product, variants },
    unit: await getDisplayUnit(),
    can: {
      edit: allows(actor, "product.update", categoryIds),
      setPrice: allows(actor, "price.update", categoryIds),
      proposePrice: allows(actor, "price.update.propose", categoryIds),
      archive: allows(actor, "product.archive", categoryIds),
      delete: allows(actor, "product.delete_permanent", categoryIds),
      seeCost: showCost,
      editCost: showCost && allows(actor, "price.update", categoryIds),
    },
    publishProblems: publishProblems(product),
  };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

async function validateReferences(details: { categoryIds: string[]; subcategoryIds: string[] | null }): Promise<string | null> {
  for (const id of details.categoryIds) if (!(await getCategory(db(), id))) return "invalid_category";
  if (details.subcategoryIds && !(await subcategoriesExist(details.subcategoryIds))) return "invalid_subcategory";
  return null;
}

/**
 * Set only by server code (the bulk import), never from a form: a product
 * may then be saved without a category. Scoped admins are still refused,
 * because a category-scoped grant cannot cover a product with no category.
 */
export interface DetailsOptions {
  allowNoCategory?: boolean;
}
const detailsSchema = (options: DetailsOptions) => (options.allowNoCategory ? uncategorizedProductDetailsSchema : productDetailsSchema);

/**
 * Creates a draft product with its main variant (and the main variant's
 * model / colour when given). The price is set directly
 * when the actor holds price.update for these categories; with
 * price.update.propose the product starts unpriced and a price request is
 * filed for approval in the same transaction.
 */
export async function createProduct(
  actor: Actor,
  input: ProductDetailsInput & { sku: string; price: string; compareAtPrice: string; options?: VariantOptionsInput },
  detailsOptions: DetailsOptions = {},
): Promise<ProductResult & { priceStatus?: "applied" | "proposed" | "none"; variantId?: string }> {
  const userId = adminId(actor, "product.create");
  const parsed = detailsSchema(detailsOptions).safeParse(input);
  if (!parsed.success) {
    await allowedCategories(actor, "product.create");
    return { status: "invalid", field: firstIssue(parsed.error) };
  }
  const details = parsed.data;
  await authorize(actor, "product.create", { type: "product", categoryIds: details.categoryIds });
  const reference = await validateReferences(details);
  if (reference) return { status: "invalid", field: reference };
  const sku = skuSchema.safeParse(input.sku.trim() === "" ? await freeSku(`CS${Date.now().toString(36).toUpperCase()}`) : input.sku);
  if (!sku.success) return { status: "invalid", field: firstIssue(sku.error) };
  const options = input.options ? variantOptionsSchema.safeParse(input.options) : null;
  if (options && !options.success) return { status: "invalid", field: firstIssue(options.error) };
  const mainOptions = options?.success && (options.data.names.fa.modelName || options.data.names.fa.colorName) ? options.data : null;

  let price: PriceChange | null = null;
  if (input.price.trim() !== "" || input.compareAtPrice.trim() !== "") {
    const parsedPrice = parsePriceChange(input, await getDisplayUnit());
    if ("error" in parsedPrice) return { status: "invalid", field: parsedPrice.error };
    price = parsedPrice;
  }
  const direct = price !== null && allows(actor, "price.update", details.categoryIds);
  if (price && !direct) await authorize(actor, "price.update.propose", { type: "product", categoryIds: details.categoryIds });
  const ttlHours = price && !direct ? await getApprovalTtlHours() : 0;

  try {
    const ids = await transaction(async (tx) => {
      await setTransactionActor(tx, userId);
      const ids = await insertProduct(tx, {
        details,
        sku: sku.data,
        price: direct && price ? price.price : 0n,
        compareAtPrice: direct && price ? price.compareAtPrice : null,
        actorId: userId,
      });
      if (mainOptions) await writeVariantOptions(tx, ids.variantId, mainOptions);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "product.created",
        entityType: "product",
        entityId: ids.productId,
        after: {
          titles: Object.fromEntries(details.texts.map((t) => [t.locale, t.title])),
          sku: sku.data.sku,
          categoryIds: details.categoryIds,
          subcategoryIds: details.subcategoryIds ?? [],
          price: direct && price ? price.price.toString() : null,
          ...(mainOptions ? { options: mainOptions } : {}),
        },
      });
      if (price && !direct) {
        const payload: PricePayload = {
          variantId: ids.variantId,
          productId: ids.productId,
          price: price.price.toString(),
          compareAtPrice: price.compareAtPrice?.toString() ?? null,
          previousPrice: "0",
          previousCompareAtPrice: null,
        };
        const approvalId = await insertPriceApproval(tx, { payload, requestedById: userId, expiresAt: new Date(Date.now() + ttlHours * 3_600_000) });
        await recordAudit(tx, actor.meta, { actorUserId: userId, action: "price.proposed", entityType: "product_variant", entityId: ids.variantId, after: { ...payload, approvalId } });
      }
      return ids;
    });
    return { status: "ok", id: ids.productId, variantId: ids.variantId, priceStatus: price ? (direct ? "applied" : "proposed") : "none" };
  } catch (error) {
    const taken = takenField(error);
    if (taken) return taken;
    if (databaseMessage(error).includes("slug_format")) return { status: "invalid", field: "invalid_slug" };
    throw error;
  }
}

/** Edits titles, categories and warranty. Moving to another category needs the permission there too. */
export async function updateProduct(actor: Actor, productId: string, input: ProductDetailsInput, options: DetailsOptions = {}): Promise<ProductResult> {
  const userId = adminId(actor, "product.update");
  const current = await loadScope(actor, productId, "product.update");
  if (!current) return { status: "not_found" };
  const parsed = detailsSchema(options).safeParse(input);
  if (!parsed.success) return { status: "invalid", field: firstIssue(parsed.error) };
  const details = parsed.data;
  await authorize(actor, "product.update", { type: "product", id: productId, categoryIds: details.categoryIds });
  const reference = await validateReferences(details);
  if (reference) return { status: "invalid", field: reference };
  const before = await getProductDetail(db(), productId);
  try {
    await transaction(async (tx) => {
      await updateProductRow(tx, productId, details, userId);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "product.updated",
        entityType: "product",
        entityId: productId,
        before: before
          ? {
              titles: Object.fromEntries(before.translations.map((t) => [t.locale, t.title])),
              categoryIds: current,
              subcategoryIds: before.subcategories.map((s) => s.subcategoryId),
              warrantyMonths: before.warrantyMonths,
            }
          : null,
        after: {
          titles: Object.fromEntries(details.texts.map((t) => [t.locale, t.title])),
          categoryIds: details.categoryIds,
          ...(details.subcategoryIds ? { subcategoryIds: details.subcategoryIds } : {}),
          warrantyMonths: details.warrantyMonths,
        },
      });
    });
    return { status: "ok", id: productId };
  } catch (error) {
    const taken = takenField(error);
    if (taken) return taken;
    if (databaseMessage(error).includes("slug_format")) return { status: "invalid", field: "invalid_slug" };
    throw error;
  }
}

/**
 * Draft <-> active needs product.update; archiving or restoring an archived
 * product needs product.archive. Publishing needs an active, priced main variant.
 */
export async function setProductStatus(actor: Actor, productId: string, status: string, now = new Date()): Promise<ProductResult> {
  const userId = adminId(actor, "product.update");
  if (!PRODUCT_STATUSES.includes(status as ProductStatusKey)) return { status: "invalid", field: "invalid_status" };
  const next = status as ProductStatusKey;
  const categoryIds = await loadScope(actor, productId, "product.update");
  if (!categoryIds) return { status: "not_found" };
  const product = await getProductDetail(db(), productId);
  if (!product) return { status: "not_found" };
  if (product.status === next) return { status: "ok", id: productId };
  if (next === "archived" || product.status === "archived") {
    await authorize(actor, "product.archive", { type: "product", id: productId, categoryIds });
  }
  if (next === "active") {
    const problems = publishProblems(product);
    if (problems.length > 0) return { status: "not_publishable", problems };
  }
  await transaction(async (tx) => {
    await setProductStatusRow(tx, productId, next, userId, now);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: next === "archived" ? "product.archived" : next === "active" ? "product.published" : "product.unpublished",
      entityType: "product",
      entityId: productId,
      before: { status: product.status },
      after: { status: next },
    });
    // The store's Telegram / Bale channels post it a minute later, at most once per product (channels module).
    if (next === "active") {
      await enqueueOutboxEvent(tx, { topic: PRODUCT_PUBLISHED_TOPIC, aggregateType: "product", aggregateId: productId, payload: {}, availableAt: new Date(now.getTime() + POST_DELAY_MS) });
    }
  });
  return { status: "ok", id: productId };
}

/**
 * Deletes an archived product (product.delete_permanent, with a fresh
 * two-factor check). The product disappears from the admin and the shop and
 * its codes and address can be reused; past orders, stock movements and the
 * ledgers keep their rows, so this is a soft delete underneath. Audited.
 */
export async function deleteProduct(actor: Actor, productId: string, now = new Date()): Promise<ProductResult> {
  const userId = adminId(actor, "product.delete_permanent");
  const categoryIds = await loadScope(actor, productId, "product.delete_permanent");
  if (!categoryIds) return { status: "not_found" };
  const product = await getProductDetail(db(), productId);
  if (!product) return { status: "not_found" };
  if (product.status !== "archived") return { status: "invalid", field: "not_archived" };
  const deleted = await transaction(async (tx) => {
    const before = await softDeleteProductRow(tx, productId, userId, now);
    if (!before) return false;
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "product.deleted",
      entityType: "product",
      entityId: productId,
      before: { status: product.status, skus: before.skus, slugs: before.slugs, categoryIds },
    });
    return true;
  });
  return deleted ? { status: "ok", id: productId } : { status: "not_found" };
}

export const BULK_PRODUCT_LIMIT = 100;

export type BulkResult = { done: number; skipped: number };

/**
 * Runs one product change for each selected id (at most BULK_PRODUCT_LIMIT).
 * An actor without the permission at all is refused up front; a product
 * outside their categories is skipped, not fatal. A missing two-factor check
 * stops the run, since nothing after it would pass either.
 */
async function forEachProduct(actor: Actor, permission: string, ids: readonly string[], run: (id: string) => Promise<ProductResult>): Promise<BulkResult> {
  adminId(actor, permission);
  if (!actor.permissions.has(permission)) await authorize(actor, permission);
  const unique = [...new Set(ids)].filter((id) => IS_UUID.test(id)).slice(0, BULK_PRODUCT_LIMIT);
  let done = 0;
  for (const id of unique) {
    try {
      if ((await run(id)).status === "ok") done += 1;
    } catch (error) {
      if (!(error instanceof AuthzError)) throw error;
    }
  }
  return { done, skipped: unique.length - done };
}

/** "Move to archive" for many products at once (product.archive on each). */
export async function archiveProducts(actor: Actor, ids: readonly string[]): Promise<BulkResult> {
  return forEachProduct(actor, "product.archive", ids, (id) => setProductStatus(actor, id, "archived"));
}

/** "Delete" for many archived products at once (product.delete_permanent on each). */
export async function deleteProducts(actor: Actor, ids: readonly string[]): Promise<BulkResult> {
  return forEachProduct(actor, "product.delete_permanent", ids, (id) => deleteProduct(actor, id));
}

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------

/**
 * Changes a variant's price, typed in the store's display unit. Applied at
 * once with price.update; filed as a request with price.update.propose
 * (one open request per variant).
 */
export async function changePrice(actor: Actor, variantId: string, input: { price: string; compareAtPrice: string }, now = new Date()): Promise<PriceResult> {
  const userId = adminId(actor, "price.update");
  if (!IS_UUID.test(variantId)) return { status: "not_found" };
  const variant = await getVariant(db(), variantId);
  if (!variant) return { status: "not_found" };
  const categoryIds = await productCategoryIds(db(), variant.productId);
  if (!categoryIds) return { status: "not_found" };
  const direct = allows(actor, "price.update", categoryIds);
  await authorize(actor, direct ? "price.update" : "price.update.propose", { type: "product_variant", id: variantId, categoryIds });

  const parsed = parsePriceChange(input, await getDisplayUnit());
  if ("error" in parsed) return { status: "invalid", field: parsed.error };
  if (parsed.price === variant.price && parsed.compareAtPrice === variant.compareAtPrice) return { status: "unchanged" };

  if (direct) {
    await transaction(async (tx) => {
      await setTransactionActor(tx, userId);
      await setVariantPriceRow(tx, variantId, parsed.price, parsed.compareAtPrice);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "price.changed",
        entityType: "product_variant",
        entityId: variantId,
        before: { price: variant.price.toString(), compareAtPrice: variant.compareAtPrice?.toString() ?? null },
        after: { price: parsed.price.toString(), compareAtPrice: parsed.compareAtPrice?.toString() ?? null },
      });
    });
    return { status: "applied" };
  }

  if (await pendingApprovalFor(db(), variantId, now)) return { status: "pending_exists" };
  const payload: PricePayload = {
    variantId,
    productId: variant.productId,
    price: parsed.price.toString(),
    compareAtPrice: parsed.compareAtPrice?.toString() ?? null,
    previousPrice: variant.price.toString(),
    previousCompareAtPrice: variant.compareAtPrice?.toString() ?? null,
  };
  const expiresAt = new Date(now.getTime() + (await getApprovalTtlHours()) * 3_600_000);
  const approvalId = await transaction(async (tx) => {
    const id = await insertPriceApproval(tx, { payload, requestedById: userId, expiresAt });
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "price.proposed", entityType: "product_variant", entityId: variantId, after: { ...payload, approvalId: id } });
    return id;
  });
  return { status: "proposed", approvalId };
}

/** Purchase cost (finance data): needs price.update and a finance view permission. */
export async function changeCost(actor: Actor, variantId: string, input: { costPrice: string }): Promise<PriceResult> {
  const userId = adminId(actor, "price.update");
  if (!IS_UUID.test(variantId)) return { status: "not_found" };
  const variant = await getVariant(db(), variantId);
  if (!variant) return { status: "not_found" };
  const categoryIds = await productCategoryIds(db(), variant.productId);
  if (!categoryIds) return { status: "not_found" };
  await authorize(actor, "price.update", { type: "product_variant", id: variantId, categoryIds });
  if (!canSeeCost(actor)) await authorize(actor, "accounting.view", { type: "product_variant", id: variantId });
  let cost: Rial | null = null;
  if (input.costPrice.trim() !== "") {
    const parsed = parsePriceChange({ price: input.costPrice, compareAtPrice: "" }, await getDisplayUnit());
    if ("error" in parsed) return { status: "invalid", field: "invalid_cost" };
    cost = parsed.price;
  }
  if (cost === variant.costPrice) return { status: "unchanged" };
  await transaction(async (tx) => {
    await setVariantCostRow(tx, variantId, cost);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "price.cost_changed",
      entityType: "product_variant",
      entityId: variantId,
      before: { costPrice: variant.costPrice?.toString() ?? null },
      after: { costPrice: cost?.toString() ?? null },
    });
  });
  return { status: "applied" };
}

// ---------------------------------------------------------------------------
// Part numbers and barcodes
// ---------------------------------------------------------------------------

export async function addIdentifier(actor: Actor, productId: string, input: IdentifierInput): Promise<ProductResult> {
  const userId = adminId(actor, "product.update");
  if (!(await loadScope(actor, productId, "product.update"))) return { status: "not_found" };
  const parsed = identifierInputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", field: firstIssue(parsed.error) };
  try {
    const id = await transaction(async (tx) => {
      const id = await insertIdentifier(tx, productId, parsed.data);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "product.identifier_added",
        entityType: "product",
        entityId: productId,
        after: { type: parsed.data.type, value: parsed.data.value },
      });
      return id;
    });
    return { status: "ok", id };
  } catch (error) {
    if (isUniqueViolation(error)) return { status: "taken", field: "identifier" };
    throw error;
  }
}

/**
 * A product's categories, for other modules that authorize product-related
 * work (fitment, inventory). No check of its own: the caller authorizes with
 * the result. null when the product doesn't exist.
 */
export async function productCategoriesForAuthorization(productId: string): Promise<string[] | null> {
  if (!IS_UUID.test(productId)) return null;
  return productCategoryIds(db(), productId);
}

/**
 * The variant with this SKU (as typed: digits, case and separators don't
 * matter), with its product's categories, for other modules that pick a
 * product by SKU (stock transfers and counts). No check of its own: the
 * caller authorizes with the categories. null when no variant has the SKU.
 */
export async function variantBySkuForAuthorization(skuInput: string): Promise<{ variantId: string; productId: string; sku: string; categoryIds: string[] } | null> {
  const parsed = skuSchema.safeParse(skuInput);
  if (!parsed.success) return null;
  const [variant] = await variantsBySku(db(), [parsed.data.skuNormalized]);
  if (!variant) return null;
  const categoryIds = await productCategoryIds(db(), variant.productId);
  return categoryIds ? { variantId: variant.id, productId: variant.productId, sku: variant.sku, categoryIds } : null;
}

// ---------------------------------------------------------------------------
// Admin screens: quick edit, models and colours
// ---------------------------------------------------------------------------

/** The first of `base`, `base-2`, `base-3`... that no variant uses yet. */
async function freeSku(base: string): Promise<string> {
  const candidates = [base, ...Array.from({ length: 40 }, (_, i) => `${base}-${i + 2}`)];
  const parsed = candidates.map((c) => ({ c, n: skuSchema.safeParse(c) })).filter((x) => x.n.success);
  const taken = await skusTaken(db(), parsed.map((x) => x.n.data!.skuNormalized));
  return parsed.find((x) => !taken.has(x.n.data!.skuNormalized))?.c ?? `${base}-${Date.now().toString(36).toUpperCase()}`;
}

export type QuickEditResult = { status: "ok"; price: PriceResult["status"] | "none" } | Exclude<ProductResult, { status: "ok" }> | Exclude<PriceResult, { status: "applied" | "proposed" | "unchanged" }>;

/**
 * The accordion on the product list: names, categories and the main
 * variant's price before and after discount. Other details (slugs,
 * descriptions, warranty) are kept. Each part is authorized as on the full
 * form; the price goes for approval when the actor may only propose it.
 */
export async function quickEditProduct(
  actor: Actor,
  productId: string,
  input: {
    faTitle: string;
    enTitle: string;
    categoryIds: string[];
    /** Brand and model tags; left out = keep the product's current ones. */
    subcategoryIds?: string[];
    priceBefore: string;
    priceAfter: string;
  },
): Promise<QuickEditResult> {
  adminId(actor, "product.update");
  if (!IS_UUID.test(productId)) return { status: "not_found" };
  const current = await getProductDetail(db(), productId);
  if (!current) {
    await loadScope(actor, productId, "product.update");
    return { status: "not_found" };
  }
  const fa = current.translations.find((t) => t.locale === "fa");
  const en = current.translations.find((t) => t.locale === "en");
  const titleChanged = (old: string | undefined, next: string) => (old ?? "") !== next;
  const updated = await updateProduct(actor, productId, {
    faTitle: input.faTitle,
    faSlug: titleChanged(fa?.title, input.faTitle.trim()) ? "" : (fa?.slug ?? ""),
    faShort: fa?.shortDescription ?? "",
    enTitle: input.enTitle,
    enSlug: input.enTitle.trim() && !titleChanged(en?.title, input.enTitle.trim()) ? (en?.slug ?? "") : "",
    enShort: en?.shortDescription ?? "",
    primaryCategoryId: input.categoryIds.includes(current.primaryCategoryId ?? "") ? (current.primaryCategoryId ?? "") : "",
    categoryIds: input.categoryIds,
    subcategoryIds: input.subcategoryIds,
    warrantyMonths: current.warrantyMonths?.toString() ?? "",
  });
  if (updated.status !== "ok") return updated;
  const main = current.variants.find((v) => v.isDefault);
  if (!main || (input.priceBefore.trim() === "" && input.priceAfter.trim() === "")) return { status: "ok", price: "none" };
  const price = await changePrice(actor, main.id, beforeAfterPrices(input));
  if (price.status === "applied" || price.status === "proposed" || price.status === "unchanged") return { status: "ok", price: price.status };
  return price;
}

export type OptionVariantResult = { status: "ok"; id: string; price: PriceResult["status"] | "none" } | Exclude<ProductResult, { status: "ok" }> | Exclude<PriceResult, { status: "applied" | "proposed" | "unchanged" }>;

/**
 * Adds a model / colour of a product with its own price. Priced at once
 * with price.update; with only price.update.propose it starts unpriced and
 * switched off, and the price goes for approval. The SKU is made from the
 * main one when left empty. Stock is set separately (inventory module).
 */
export async function addOptionVariant(
  actor: Actor,
  productId: string,
  input: { sku: string; options: VariantOptionsInput; priceBefore: string; priceAfter: string },
): Promise<OptionVariantResult> {
  const userId = adminId(actor, "product.update");
  const categoryIds = await loadScope(actor, productId, "product.update");
  if (!categoryIds) return { status: "not_found" };
  const options = variantOptionsSchema.safeParse(input.options);
  if (!options.success) return { status: "invalid", field: firstIssue(options.error) };
  if (!options.data.names.fa.modelName && !options.data.names.fa.colorName) return { status: "invalid", field: "option_required" };
  const product = await getProductDetail(db(), productId);
  if (!product) return { status: "not_found" };
  const mainSku = product.variants.find((v) => v.isDefault)?.sku ?? "CS";
  const sku = skuSchema.safeParse(input.sku.trim() === "" ? await freeSku(`${mainSku}-${product.variants.length + 1}`) : input.sku);
  if (!sku.success) return { status: "invalid", field: firstIssue(sku.error) };
  const hasPrice = input.priceBefore.trim() !== "" || input.priceAfter.trim() !== "";
  if (!hasPrice) return { status: "invalid", field: "invalid_price" };
  const parsedPrice = parsePriceChange(beforeAfterPrices(input), await getDisplayUnit());
  if ("error" in parsedPrice) return { status: "invalid", field: parsedPrice.error };
  const direct = allows(actor, "price.update", categoryIds);
  try {
    const id = await transaction(async (tx) => {
      await setTransactionActor(tx, userId);
      const id = await insertOptionVariant(tx, productId, {
        sku: sku.data,
        price: direct ? parsedPrice.price : 0n,
        compareAtPrice: direct ? parsedPrice.compareAtPrice : null,
        isActive: direct,
      });
      await writeVariantOptions(tx, id, options.data);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "product.variant_created",
        entityType: "product_variant",
        entityId: id,
        after: { productId, sku: sku.data.sku, options: options.data, price: direct ? parsedPrice.price.toString() : null },
      });
      return id;
    });
    if (direct) return { status: "ok", id, price: "applied" };
    const proposed = await changePrice(actor, id, beforeAfterPrices(input));
    if (proposed.status === "applied" || proposed.status === "proposed" || proposed.status === "unchanged") return { status: "ok", id, price: proposed.status };
    return proposed;
  } catch (error) {
    const taken = takenField(error);
    if (taken) return taken as Exclude<ProductResult, { status: "ok" }>;
    throw error;
  }
}

/** Saves a variant's model / colour, price before and after discount, and whether it is on sale. */
export async function updateOptionVariant(
  actor: Actor,
  variantId: string,
  input: { options: VariantOptionsInput; priceBefore: string; priceAfter: string; isActive: boolean },
): Promise<OptionVariantResult> {
  const userId = adminId(actor, "product.update");
  if (!IS_UUID.test(variantId)) return { status: "not_found" };
  const variant = await getVariant(db(), variantId);
  if (!variant || !(await loadScope(actor, variant.productId, "product.update"))) return { status: "not_found" };
  const options = variantOptionsSchema.safeParse(input.options);
  if (!options.success) return { status: "invalid", field: firstIssue(options.error) };
  if (!variant.isDefault && !options.data.names.fa.modelName && !options.data.names.fa.colorName) return { status: "invalid", field: "option_required" };
  let price: PriceResult["status"] | "none" = "none";
  if (input.priceBefore.trim() !== "" || input.priceAfter.trim() !== "") {
    const changed = await changePrice(actor, variantId, beforeAfterPrices(input));
    if (changed.status !== "applied" && changed.status !== "proposed" && changed.status !== "unchanged") return changed;
    price = changed.status;
  }
  const fresh = await getVariant(db(), variantId);
  if (input.isActive && fresh && fresh.price <= 0n) return { status: "invalid", field: "variant_unpriced" };
  // The main variant can't be switched off here: the product would have nothing to sell.
  const isActive = variant.isDefault ? true : input.isActive;
  await transaction(async (tx) => {
    await writeVariantOptions(tx, variantId, options.data);
    if (isActive !== variant.isActive) await setVariantActiveRow(tx, variantId, isActive);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "product.variant_updated",
      entityType: "product_variant",
      entityId: variantId,
      before: { isActive: variant.isActive },
      after: { isActive, options: options.data },
    });
  });
  return { status: "ok", id: variantId, price };
}

/** Removes a model / colour (never the main variant). Past orders keep their own copy of it. */
export async function removeVariant(actor: Actor, variantId: string): Promise<ProductResult> {
  const userId = adminId(actor, "product.update");
  if (!IS_UUID.test(variantId)) return { status: "not_found" };
  const variant = await getVariant(db(), variantId);
  if (!variant || !(await loadScope(actor, variant.productId, "product.update"))) return { status: "not_found" };
  if (variant.isDefault) return { status: "invalid", field: "main_variant" };
  const removed = await transaction(async (tx) => {
    const ok = await softDeleteVariantRow(tx, variantId);
    if (ok) await recordAudit(tx, actor.meta, { actorUserId: userId, action: "product.variant_removed", entityType: "product_variant", entityId: variantId, before: { sku: variant.sku } });
    return ok;
  });
  return removed ? { status: "ok", id: variantId } : { status: "not_found" };
}
