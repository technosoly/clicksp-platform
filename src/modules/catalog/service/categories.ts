import "server-only";
import { imageRenditions } from "@/modules/media/service/images";
import { db, transaction } from "@/lib/db";
import { recordAudit } from "@/modules/audit/service/audit";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize } from "@/modules/rbac/service/authorize";
import { categoryInputSchema, firstIssue, type CategoryData, type CategoryInput } from "../domain/catalog-input";
import {
  categoryWithDescendants,
  categoryUsage,
  databaseMessage,
  deleteCategoryRow,
  getCategory,
  insertCategory,
  isUniqueViolation,
  moveCategoryRow,
  listCategories as listCategoryRows,
  updateCategoryRow,
  type CategoryRow,
} from "../repo/catalog-repo";
import { adminId, allowedCategories, allows, IS_UUID } from "./catalog-access";

/**
 * Category tree management (category.manage). Store Staff hold it for their
 * categories only: they can add and edit categories below the ones they
 * cover, but not create top-level categories or move a category out of
 * their area. Deleting a category also needs it for every category (see
 * deleteCategory).
 */

export type CatalogResult =
  | { status: "ok"; id: string }
  | { status: "invalid"; field: string }
  | { status: "not_found" }
  | { status: "taken" }
  | { status: "has_products"; count: number };

export interface CategoryListItem extends CategoryRow {
  editable: boolean;
}

/** The tree for the category screen (scoped actors see their part of it). */
export async function listCategoriesForAdmin(actor: Actor): Promise<{ rows: CategoryListItem[]; canCreateRoot: boolean }> {
  const allowed = await allowedCategories(actor, "category.manage");
  const rows = await listCategoryRows(db());
  const visible = allowed === null ? rows : rows.filter((r) => allowed.includes(r.id));
  return {
    rows: visible.map((r) => ({ ...r, editable: allows(actor, "category.manage", [r.id]) })),
    canCreateRoot: allows(actor, "category.manage", undefined),
  };
}

/**
 * Categories a product may be filed under by this actor (product.create or
 * product.update), for pickers. Inactive categories are included so existing
 * products keep showing their category.
 */
export async function categoryOptions(actor: Actor, permission: "product.create" | "product.update" | "product.view"): Promise<CategoryRow[]> {
  const allowed = await allowedCategories(actor, permission);
  const rows = await listCategoryRows(db());
  return allowed === null ? rows : rows.filter((r) => allowed.includes(r.id));
}

export async function getCategoryForAdmin(actor: Actor, id: string) {
  if (!IS_UUID.test(id)) return null;
  await authorize(actor, "category.manage", { type: "category", id, categoryIds: [id] }, { stepUp: false });
  const category = await getCategory(db(), id);
  if (!category) return null;
  // Parents it may be moved under: anything but itself and its subtree, and
  // only for unscoped managers (see updateCategory); others keep the current one.
  const canMove = allows(actor, "category.manage", undefined);
  const subtree = new Set(await categoryWithDescendants(db(), id));
  const all = await listCategoryRows(db());
  const parents = all.filter((r) => !subtree.has(r.id) && (canMove || r.id === category.parentId));
  const image = category.imageMediaId ? await imageRenditions(category.imageMediaId) : [];
  const usage = await categoryUsage(db(), id);
  return {
    category,
    parents,
    canMakeRoot: canMove,
    image,
    canSetImage: allows(actor, "media.upload", [id]),
    // Deleting needs category.manage for every category (see deleteCategory).
    canDelete: canMove,
    usage: { children: usage.children, products: usage.productIds.length },
  };
}

function failure(error: unknown): CatalogResult {
  if (isUniqueViolation(error)) return { status: "taken" };
  const message = databaseMessage(error);
  if (message.includes("own ancestor") || message.includes("too deep") || message.includes("categories_depth_range") || message.includes("own_parent")) return { status: "invalid", field: "invalid_parent" };
  if (message.includes("slug_format")) return { status: "invalid", field: "invalid_slug" };
  throw error;
}

async function authorizeParent(actor: Actor, parentId: string | null, categoryId?: string): Promise<void> {
  // A top-level category needs the permission for every category (unscoped).
  await authorize(actor, "category.manage", parentId ? { type: "category", id: categoryId, categoryIds: [parentId] } : { type: "category", id: categoryId });
}

export async function createCategory(actor: Actor, input: CategoryInput): Promise<CatalogResult> {
  const userId = adminId(actor, "category.manage");
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) {
    await allowedCategories(actor, "category.manage");
    return { status: "invalid", field: firstIssue(parsed.error) };
  }
  const data = parsed.data;
  if (data.parentId && !(await getCategory(db(), data.parentId))) return { status: "invalid", field: "invalid_parent" };
  await authorizeParent(actor, data.parentId);
  try {
    const id = await transaction(async (tx) => {
      const id = await insertCategory(tx, data);
      await recordAudit(tx, actor.meta, { actorUserId: userId, action: "category.created", entityType: "category", entityId: id, after: summary(data) });
      return id;
    });
    return { status: "ok", id };
  } catch (error) {
    return failure(error);
  }
}

export async function updateCategory(actor: Actor, id: string, input: CategoryInput): Promise<CatalogResult> {
  const userId = adminId(actor, "category.manage");
  if (!IS_UUID.test(id)) return { status: "not_found" };
  await authorize(actor, "category.manage", { type: "category", id, categoryIds: [id] });
  const current = await getCategory(db(), id);
  if (!current) return { status: "not_found" };
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", field: firstIssue(parsed.error) };
  const data = parsed.data;
  if (data.parentId !== current.parentId) {
    if (data.parentId === id) return { status: "invalid", field: "invalid_parent" };
    if (data.parentId && !(await getCategory(db(), data.parentId))) return { status: "invalid", field: "invalid_parent" };
    // Moving a category changes which staff its products are visible to
    // (scopes cover descendants), so only unscoped category managers may move.
    await authorize(actor, "category.manage", { type: "category", id });
  }
  try {
    await transaction(async (tx) => {
      await updateCategoryRow(tx, id, data);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "category.updated",
        entityType: "category",
        entityId: id,
        before: {
          parentId: current.parentId,
          isActive: current.isActive,
          isVehicleSystem: current.isVehicleSystem,
          sortOrder: current.sortOrder,
          names: current.names,
        },
        after: summary(data),
      });
    });
    return { status: "ok", id };
  } catch (error) {
    return failure(error);
  }
}

function summary(data: CategoryData) {
  return {
    parentId: data.parentId,
    isActive: data.isActive,
    isVehicleSystem: data.isVehicleSystem,
    sortOrder: data.sortOrder,
    names: Object.fromEntries(data.names.map((n) => [n.locale, { name: n.name, slug: n.slug }])),
  };
}

/**
 * Drag and drop on the category screen: puts a category under a new parent
 * (or at the top level) at a position among its new siblings. Moving changes
 * which staff see its products (scopes cover descendants), so it needs
 * category.manage for every category, as moving on the edit form does.
 */
export async function moveCategory(actor: Actor, id: string, input: { parentId: string | null; order: string[] }): Promise<CatalogResult> {
  const userId = adminId(actor, "category.manage");
  if (!IS_UUID.test(id)) return { status: "not_found" };
  await authorize(actor, "category.manage", { type: "category", id });
  const current = await getCategory(db(), id);
  if (!current) return { status: "not_found" };
  const parentId = input.parentId && IS_UUID.test(input.parentId) ? input.parentId : null;
  if (input.parentId && !parentId) return { status: "invalid", field: "invalid_parent" };
  if (parentId === id) return { status: "invalid", field: "invalid_parent" };
  if (parentId && !(await getCategory(db(), parentId))) return { status: "invalid", field: "invalid_parent" };
  const order = input.order.filter((x) => IS_UUID.test(x)).slice(0, 500);
  try {
    await transaction(async (tx) => {
      await moveCategoryRow(tx, id, parentId, order);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "category.moved",
        entityType: "category",
        entityId: id,
        before: { parentId: current.parentId, sortOrder: current.sortOrder },
        after: { parentId, position: order.indexOf(id) },
      });
    });
    return { status: "ok", id };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Deletes a category (category.manage for every category: products move out
 * of it and staff scopes on it go, so access changes). Refused while it has
 * sub-categories or a tax rule uses it. When products are filed under it the
 * admin must confirm (`detachProducts`): the products are only taken out of
 * this category and keep everything else; their ids are kept in the audit log.
 */
export async function deleteCategory(actor: Actor, id: string, opts: { detachProducts: boolean }): Promise<CatalogResult> {
  const userId = adminId(actor, "category.manage");
  if (!IS_UUID.test(id)) return { status: "not_found" };
  await authorize(actor, "category.manage", { type: "category", id });
  const current = await getCategory(db(), id);
  if (!current) return { status: "not_found" };
  const usage = await categoryUsage(db(), id);
  if (usage.children > 0) return { status: "invalid", field: "category_has_children" };
  if (usage.taxRules > 0) return { status: "invalid", field: "category_in_use" };
  if (usage.productIds.length > 0 && !opts.detachProducts) return { status: "has_products", count: usage.productIds.length };
  await transaction(async (tx) => {
    await deleteCategoryRow(tx, id);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "category.deleted",
      entityType: "category",
      entityId: id,
      before: {
        parentId: current.parentId,
        isActive: current.isActive,
        sortOrder: current.sortOrder,
        names: current.names,
        productIds: usage.productIds,
        staffScopesRemoved: usage.staffScopes,
      },
    });
  });
  return { status: "ok", id };
}
