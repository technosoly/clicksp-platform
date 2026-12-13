"use server";

import { redirect } from "@/lib/i18n/navigation";
import { localeOf, runAdminAction, text, type ActionState } from "@/modules/identity/api/admin-action";
import type { UploadedFile } from "@/modules/media/service/images";
import { setCategoryImage, type PictureResult } from "../service/catalog-pictures";
import { createCategory, deleteCategory, moveCategory, updateCategory, type CatalogResult } from "../service/categories";
import { createSubcategory, deleteSubcategory, updateSubcategory, type SubcategoryResult } from "../service/subcategories";
import {
  addProductImage,
  makePrimaryProductImage,
  removeProductImage,
  reorderProductImage,
  setVariantImage,
  type ImageResult,
} from "../service/product-images";
import { cancelOwnPriceRequest, decidePriceRequest, type ApprovalResult } from "../service/price-approvals";
import { setVariantStock } from "@/modules/inventory/service/stock";
import { beforeAfterPrices, newVersionProblem, stockSchema, type NewVersionInput } from "../domain/catalog-input";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import {
  addOptionVariant,
  quickEditProduct,
  removeVariant,
  updateOptionVariant,
  changeCost,
  createProduct,
  setProductStatus,
  archiveProducts,
  deleteProduct,
  deleteProducts,
  type BulkResult,
  updateProduct,
  type PriceResult,
  type ProductResult,
} from "../service/products";

/**
 * Server Actions for the catalog screens. They only read the form and call
 * the services, which authorize every call (hidden ids included).
 */

function catalogFailure(result: Exclude<CatalogResult, { status: "ok" }>): ActionState {
  if (result.status === "invalid") return { error: result.field };
  if (result.status === "taken") return { error: "slug_taken" };
  return { error: result.status };
}

function productFailure(result: Exclude<ProductResult, { status: "ok" }>): ActionState {
  switch (result.status) {
    case "invalid":
      return { error: result.field };
    case "taken":
      return { error: `${result.field}_taken` };
    case "not_publishable":
      return { error: result.problems[0] ?? "not_publishable" };
    default:
      return { error: result.status };
  }
}

function priceState(result: PriceResult): ActionState {
  switch (result.status) {
    case "applied":
      return { ok: true, message: "priceSaved" };
    case "proposed":
      return { ok: true, message: "priceProposed" };
    case "unchanged":
      return { ok: true, message: "unchanged" };
    case "invalid":
      return { error: result.field };
    default:
      return { error: result.status };
  }
}

const names = (form: FormData) => ({ faName: text(form, "faName"), faSlug: text(form, "faSlug"), enName: text(form, "enName"), enSlug: text(form, "enSlug") });

export async function createCategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await createCategory(actor, {
      ...names(form),
      parentId: text(form, "parentId"),
      isVehicleSystem: form.get("isVehicleSystem") === "on",
      isActive: true,
      sortOrder: text(form, "sortOrder"),
    });
    return result.status === "ok" ? { ok: true, message: "categoryCreated" } : catalogFailure(result);
  });
}

export async function updateCategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await updateCategory(actor, text(form, "categoryId"), {
      ...names(form),
      parentId: text(form, "parentId"),
      isVehicleSystem: form.get("isVehicleSystem") === "on",
      isActive: form.get("isActive") === "on",
      sortOrder: text(form, "sortOrder"),
    });
    return result.status === "ok" ? { ok: true, message: "saved" } : catalogFailure(result);
  });
}

const productDetails = (form: FormData) => ({
  faTitle: text(form, "faTitle"),
  faSlug: text(form, "faSlug"),
  faShort: text(form, "faShort"),
  enTitle: text(form, "enTitle"),
  enSlug: text(form, "enSlug"),
  enShort: text(form, "enShort"),
  // The main category stays while it is still ticked; otherwise the first ticked one takes over.
  primaryCategoryId: form.getAll("categoryIds").includes(text(form, "currentPrimaryCategoryId")) ? text(form, "currentPrimaryCategoryId") : "",
  categoryIds: form.getAll("categoryIds").filter((v): v is string => typeof v === "string" && v !== ""),
  // Only forms that show the brand and model boxes send them (a marker field says so).
  subcategoryIds: form.get("subcategoriesShown") === "1" ? form.getAll("subcategoryIds").filter((v): v is string => typeof v === "string" && v !== "") : undefined,
  warrantyMonths: text(form, "warrantyMonths"),
});

/** Most extra versions (models / colours) the new product form offers at once. */
const MAX_NEW_VERSIONS = 10;

const versionFields = (form: FormData, prefix: string): NewVersionInput => ({
  sku: text(form, `${prefix}sku`),
  options: {
    modelFa: text(form, `${prefix}modelFa`),
    modelEn: text(form, `${prefix}modelEn`),
    colorFa: text(form, `${prefix}colorFa`),
    colorEn: text(form, `${prefix}colorEn`),
    colorHex: form.get(`${prefix}useColor`) === "on" ? text(form, `${prefix}colorHex`) : "",
  },
  priceBefore: text(form, `${prefix}priceBefore`),
  priceAfter: text(form, `${prefix}priceAfter`),
  stock: text(form, `${prefix}stock`),
});

/** What the new product form gets back: the new ids, so it can upload the photos next. */
export interface NewProductState extends ActionState {
  productId?: string;
  /** Saved version ids by their slot on the form (0 = the main version). */
  variantIds?: Record<number, string>;
  /** The slot of the version a refusal is about. */
  slot?: number;
}

/**
 * Creates a product with everything the new product form holds: details,
 * categories, brand and model tags, the main version (model / colour,
 * prices, stock) and extra versions. Extra versions are checked before
 * anything is saved. Photos follow, one request each, from the form.
 */
export async function createProductAction(_prev: NewProductState, form: FormData): Promise<NewProductState> {
  const extra: { slot: number; input: NewVersionInput }[] = [];
  for (let slot = 1; slot <= MAX_NEW_VERSIONS; slot++) {
    // A removed version's fields are disabled, so they are not in the form at all.
    if (form.has(`v${slot}-modelFa`)) extra.push({ slot, input: versionFields(form, `v${slot}-`) });
  }
  let ids: { productId: string; variantIds: Record<number, string> } | null = null;
  let failedSlot: number | undefined;
  const state = await runAdminAction(form, async (actor) => {
    if (extra.length > 0) {
      const unit = await getDisplayUnit();
      for (const v of extra) {
        const problem = newVersionProblem(v.input, unit);
        if (problem) {
          failedSlot = v.slot;
          return { error: problem };
        }
      }
    }
    const main = versionFields(form, "");
    const result = await createProduct(actor, { ...productDetails(form), sku: main.sku, options: main.options, ...beforeAfterPrices(main) });
    if (result.status !== "ok") return productFailure(result);
    ids = { productId: result.id, variantIds: {} };
    let message = result.priceStatus === "proposed" ? "productCreatedPriceProposed" : "productCreated";
    if (result.variantId) {
      ids.variantIds[0] = result.variantId;
      if (await applyStock(actor, form, result.id, result.variantId)) message = "productCreatedStockFailed";
    }
    for (const v of extra) {
      const added = await addOptionVariant(actor, result.id, v.input);
      if (added.status !== "ok") {
        message = "productCreatedVersionsFailed";
        continue;
      }
      ids.variantIds[v.slot] = added.id;
      if (await applyStock(actor, form, result.id, added.id, `v${v.slot}-stock`)) message = "productCreatedStockFailed";
    }
    return { ok: true, message };
  });
  if (state.error) return { ...state, slot: failedSlot };
  const created = ids as { productId: string; variantIds: Record<number, string> } | null;
  return created ? { ...state, productId: created.productId, variantIds: created.variantIds } : state;
}

export async function updateProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await updateProduct(actor, text(form, "productId"), productDetails(form));
    return result.status === "ok" ? { ok: true, message: "saved" } : productFailure(result);
  });
}

export async function setProductStatusAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await setProductStatus(actor, text(form, "productId"), text(form, "status"));
    return result.status === "ok" ? { ok: true, message: "statusChanged" } : productFailure(result);
  });
}

/** Deletes one archived product; from its own page ("returnTo" = list) the admin goes back to the archive. */
export async function deleteProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let deleted = false;
  const state = await runAdminAction(form, async (actor) => {
    const result = await deleteProduct(actor, text(form, "productId"));
    if (result.status !== "ok") return productFailure(result);
    deleted = true;
    return { ok: true, message: "productDeleted" };
  });
  if (deleted && text(form, "returnTo") === "list") redirect({ href: "/admin/products?status=archived", locale: localeOf(form) });
  return state;
}

function bulkState(result: BulkResult, done: string): ActionState {
  if (result.done === 0) return { error: result.skipped === 0 ? "nothing_selected" : "bulk_none" };
  return { ok: true, message: result.skipped > 0 ? "bulkPartial" : done };
}

const selectedIds = (form: FormData) => form.getAll("productIds").filter((v): v is string => typeof v === "string");

export async function archiveProductsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => bulkState(await archiveProducts(actor, selectedIds(form)), "bulkArchived"));
}

export async function deleteProductsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => bulkState(await deleteProducts(actor, selectedIds(form)), "bulkDeleted"));
}

export async function changeCostAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => priceState(await changeCost(actor, text(form, "variantId"), { costPrice: text(form, "costPrice") })));
}

function approvalState(result: ApprovalResult): ActionState {
  if (result.status === "ok") return { ok: true, message: `request_${result.outcome}` };
  if (result.status === "invalid") return { error: result.field };
  return { error: `request_${result.status}` };
}

export async function decidePriceRequestAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const decision = text(form, "decision") === "approve" ? "approve" : "reject";
    return approvalState(await decidePriceRequest(actor, text(form, "approvalId"), decision, text(form, "note")));
  });
}

export async function cancelPriceRequestAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => approvalState(await cancelOwnPriceRequest(actor, text(form, "approvalId"))));
}

// Product photos ------------------------------------------------------------

function imageState(result: ImageResult, message: string): ActionState {
  if (result.status === "ok") return { ok: true, message, id: result.id };
  return { error: result.status === "invalid" ? result.field : result.status };
}

export async function addProductImageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const file = form.get("image");
    if (!(file instanceof File) || file.size === 0) return { error: "image_missing" };
    const result = await addProductImage(
      actor,
      text(form, "productId"),
      { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      { fa: text(form, "altFa"), en: text(form, "altEn") },
    );
    return imageState(result, "imageAdded");
  });
}

export async function productImageCommandAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const productId = text(form, "productId");
    const imageId = text(form, "imageId");
    switch (text(form, "command")) {
      case "primary":
        return imageState(await makePrimaryProductImage(actor, productId, imageId), "imagePrimary");
      case "up":
      case "down":
        return imageState(await reorderProductImage(actor, productId, imageId, text(form, "command")), "imageMoved");
      case "remove":
        return imageState(await removeProductImage(actor, productId, imageId), "imageRemoved");
      default:
        return { error: "invalid" };
    }
  });
}

/** The photo shown for one version (colour, model) on the product page. */
export async function variantImageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => imageState(await setVariantImage(actor, text(form, "productId"), text(form, "variantId"), text(form, "imageId")), "variantImageSaved"));
}

// Category pictures -----------------------------------------

async function pictureFile(form: FormData): Promise<UploadedFile | "missing" | null> {
  if (text(form, "command") === "remove") return null;
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return "missing";
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function pictureState(result: PictureResult, removed: boolean): ActionState {
  if (result.status === "ok") return { ok: true, message: removed ? "imageRemoved" : "imageAdded" };
  return { error: result.status === "invalid" ? result.field : result.status };
}

export async function categoryImageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const file = await pictureFile(form);
    if (file === "missing") return { error: "image_missing" };
    return pictureState(await setCategoryImage(actor, text(form, "categoryId"), file), file === null);
  });
}

// Product list quick edit, models and colours ------------------------------------

function quickPriceMessage(price: string): string {
  return price === "proposed" ? "savedPriceProposed" : "saved";
}

export async function quickEditProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await quickEditProduct(actor, text(form, "productId"), {
      faTitle: text(form, "faTitle"),
      enTitle: text(form, "enTitle"),
      categoryIds: form.getAll("categoryIds").filter((v): v is string => typeof v === "string" && v !== ""),
      subcategoryIds: form.get("subcategoriesShown") === "1" ? form.getAll("subcategoryIds").filter((v): v is string => typeof v === "string" && v !== "") : undefined,
      priceBefore: text(form, "priceBefore"),
      priceAfter: text(form, "priceAfter"),
    });
    if (result.status === "ok") {
      const variantId = text(form, "variantId");
      const stock = variantId ? await applyStock(actor, form, text(form, "productId"), variantId) : null;
      if (stock) return { error: stock };
      return { ok: true, message: quickPriceMessage(result.price) };
    }
    return result.status === "taken" ? { error: `${result.field}_taken` } : result.status === "invalid" ? { error: result.field } : result.status === "not_publishable" ? { error: "not_publishable" } : { error: result.status };
  });
}

const optionFields = (form: FormData) => ({
  modelFa: text(form, "modelFa"),
  modelEn: text(form, "modelEn"),
  colorFa: text(form, "colorFa"),
  colorEn: text(form, "colorEn"),
  colorHex: form.get("useColor") === "on" ? text(form, "colorHex") : "",
});

/** Sets the typed stock when the field was filled in (and the admin may adjust stock). */
async function applyStock(actor: Parameters<typeof setVariantStock>[0], form: FormData, productId: string, variantId: string, field = "stock"): Promise<string | null> {
  const raw = text(form, field);
  if (raw.trim() === "" || !actor.permissions.has("inventory.adjust")) return null;
  const parsed = stockSchema.safeParse(raw);
  if (!parsed.success) return "invalid_stock";
  const result = await setVariantStock(actor, productId, variantId, parsed.data);
  return result.status === "ok" ? null : result.status === "invalid" ? result.field : result.status;
}

export async function addOptionVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const productId = text(form, "productId");
    const result = await addOptionVariant(actor, productId, { sku: text(form, "sku"), options: optionFields(form), priceBefore: text(form, "priceBefore"), priceAfter: text(form, "priceAfter") });
    if (result.status !== "ok") return result.status === "taken" ? { error: `${result.field}_taken` } : result.status === "invalid" ? { error: result.field } : { error: result.status };
    const stock = await applyStock(actor, form, productId, result.id);
    if (stock) return { error: stock };
    return { ok: true, message: result.price === "proposed" ? "variantAddedPriceProposed" : "variantAdded" };
  });
}

export async function updateOptionVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const variantId = text(form, "variantId");
    const result = await updateOptionVariant(actor, variantId, {
      options: optionFields(form),
      priceBefore: text(form, "priceBefore"),
      priceAfter: text(form, "priceAfter"),
      isActive: form.get("isActive") === "on",
    });
    if (result.status !== "ok") return result.status === "invalid" ? { error: result.field } : result.status === "taken" ? { error: `${result.field}_taken` } : { error: result.status };
    const stock = await applyStock(actor, form, text(form, "productId"), variantId);
    if (stock) return { error: stock };
    return { ok: true, message: quickPriceMessage(result.price) };
  });
}

export async function removeVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await removeVariant(actor, text(form, "variantId"));
    return result.status === "ok" ? { ok: true, message: "variantRemoved" } : productFailure(result);
  });
}

/** Drag and drop on the category tree. */
export async function moveCategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    let order: string[] = [];
    try {
      const parsed: unknown = JSON.parse(text(form, "order") || "[]");
      if (Array.isArray(parsed)) order = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      return { error: "invalid" };
    }
    const result = await moveCategory(actor, text(form, "categoryId"), { parentId: text(form, "parentId") || null, order });
    return result.status === "ok" ? { ok: true, message: "categoryMoved" } : catalogFailure(result);
  });
}

/** Deletes a category; products in it need the "take them out" box ticked. Goes back to the list when done. */
export async function deleteCategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let deleted = false;
  const state = await runAdminAction(form, async (actor) => {
    const result = await deleteCategory(actor, text(form, "categoryId"), { detachProducts: form.get("detachProducts") === "on" });
    if (result.status === "ok") {
      deleted = true;
      return { ok: true, message: "categoryDeleted" };
    }
    return result.status === "has_products" ? { error: "category_has_products" } : catalogFailure(result);
  });
  if (deleted && text(form, "returnTo") === "list") redirect({ href: "/admin/categories?deleted=1", locale: localeOf(form) });
  return state;
}

// Sub-categories (brand, model) ------------------------------------------------

function subcategoryState(result: SubcategoryResult, message: string): ActionState {
  if (result.status === "ok") return { ok: true, message };
  if (result.status === "invalid") return { error: result.field };
  if (result.status === "taken") return { error: "subcategory_taken" };
  return { error: result.status };
}

const subcategoryFields = (form: FormData) => ({
  faName: text(form, "faName"),
  enName: text(form, "enName"),
  sortOrder: text(form, "sortOrder"),
});

export async function createSubcategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) =>
    subcategoryState(await createSubcategory(actor, { ...subcategoryFields(form), kind: text(form, "kind") as "brand", isActive: true }), "subcategoryCreated"),
  );
}

export async function updateSubcategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) =>
    subcategoryState(await updateSubcategory(actor, text(form, "subcategoryId"), { ...subcategoryFields(form), isActive: form.get("isActive") === "on" }), "saved"),
  );
}

export async function deleteSubcategoryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => subcategoryState(await deleteSubcategory(actor, text(form, "subcategoryId")), "subcategoryDeleted"));
}
