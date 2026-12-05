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
  updateProductImage,
  type ImageResult,
} from "../service/product-images";
import { cancelOwnPriceRequest, decidePriceRequest, type ApprovalResult } from "../service/price-approvals";
import { setVariantStock } from "@/modules/inventory/service/stock";
import { beforeAfterPrices, stockSchema } from "../domain/catalog-input";
import {
  addIdentifier,
  addOptionVariant,
  addVariant,
  quickEditProduct,
  removeVariant,
  updateOptionVariant,
  changeCost,
  changePrice,
  createProduct,
  removeIdentifier,
  setProductStatus,
  updateProduct,
  updateVariant,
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

export async function createProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let productId: string | null = null;
  let message = "productCreated";
  const state = await runAdminAction(form, async (actor) => {
    const prices = beforeAfterPrices({ priceBefore: text(form, "priceBefore"), priceAfter: text(form, "priceAfter") });
    const result = await createProduct(actor, { ...productDetails(form), sku: text(form, "sku"), ...prices });
    if (result.status !== "ok") return productFailure(result);
    productId = result.id;
    if (result.priceStatus === "proposed") message = "productCreatedPriceProposed";
    if (result.variantId) {
      const stock = await applyStock(actor, form, result.id, result.variantId);
      if (stock) message = "productCreatedStockFailed";
    }
    return { ok: true, message };
  });
  if (productId) redirect({ href: `/admin/products/${productId}?created=${message}`, locale: localeOf(form) });
  return state;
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

const variantDetails = (form: FormData) => ({
  sku: text(form, "sku"),
  weightGrams: text(form, "weightGrams"),
  lengthMm: text(form, "lengthMm"),
  widthMm: text(form, "widthMm"),
  heightMm: text(form, "heightMm"),
  minOrderQty: text(form, "minOrderQty"),
  maxOrderQty: text(form, "maxOrderQty"),
  isActive: form.get("isActive") === "on",
});

export async function addVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await addVariant(actor, text(form, "productId"), { ...variantDetails(form), isActive: false });
    return result.status === "ok" ? { ok: true, message: "variantAdded" } : productFailure(result);
  });
}

export async function updateVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await updateVariant(actor, text(form, "variantId"), variantDetails(form));
    return result.status === "ok" ? { ok: true, message: "saved" } : productFailure(result);
  });
}

export async function changePriceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) =>
    priceState(await changePrice(actor, text(form, "variantId"), { price: text(form, "price"), compareAtPrice: text(form, "compareAtPrice") })),
  );
}

export async function changeCostAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => priceState(await changeCost(actor, text(form, "variantId"), { costPrice: text(form, "costPrice") })));
}

export async function addIdentifierAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await addIdentifier(actor, text(form, "productId"), { type: text(form, "type") as "oem", value: text(form, "value") });
    return result.status === "ok" ? { ok: true, message: "identifierAdded" } : productFailure(result);
  });
}

export async function removeIdentifierAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) => {
    const result = await removeIdentifier(actor, text(form, "productId"), text(form, "identifierId"));
    return result.status === "ok" ? { ok: true, message: "identifierRemoved" } : productFailure(result);
  });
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
  if (result.status === "ok") return { ok: true, message };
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

export async function updateProductImageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return runAdminAction(form, async (actor) =>
    imageState(await updateProductImage(actor, text(form, "productId"), text(form, "imageId"), { fa: text(form, "altFa"), en: text(form, "altEn") }), "saved"),
  );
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
async function applyStock(actor: Parameters<typeof setVariantStock>[0], form: FormData, productId: string, variantId: string): Promise<string | null> {
  const raw = text(form, "stock");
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
