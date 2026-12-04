import "server-only";
import { db, transaction } from "@/lib/db";
import { recordAudit } from "@/modules/audit/service/audit";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize } from "@/modules/rbac/service/authorize";
import { firstIssue, subcategoryInputSchema, type SubcategoryData, type SubcategoryInput } from "../domain/catalog-input";
import {
  deleteSubcategoryRow,
  existingSubcategoryIds,
  getSubcategory,
  insertSubcategory,
  listSubcategories,
  subcategoryNameTaken,
  updateSubcategoryRow,
  type SubcategoryRow,
} from "../repo/subcategory-repo";
import { adminId, allowedCategories, IS_UUID } from "./catalog-access";

/**
 * Sub-categories: the brand and model lists products are tagged with, kept
 * apart from the main category tree. Adding, editing and deleting them needs
 * category.manage for every category (unscoped): they cut across all
 * categories, so Store Staff, whose grant covers some categories, can't.
 * Products pick them on the product form (product.create / product.update).
 */

export type SubcategoryResult = { status: "ok"; id: string } | { status: "invalid"; field: string } | { status: "not_found" } | { status: "taken" };

export type { SubcategoryRow };

/** Unscoped category.manage: the only way to change the brand and model lists. */
async function authorizeManage(actor: Actor, id?: string): Promise<string> {
  const userId = adminId(actor, "category.manage");
  await authorize(actor, "category.manage", { type: "subcategory", id });
  return userId;
}

/** The sub-category screen: every brand and model, with how many products carry each. */
export async function listSubcategoriesForAdmin(actor: Actor): Promise<SubcategoryRow[]> {
  adminId(actor, "category.manage");
  await authorize(actor, "category.manage", { type: "subcategory" }, { stepUp: false });
  return listSubcategories(db());
}

/** Brands and models to tick on the product form (inactive ones too, so a product keeps showing its own). */
export async function subcategoryOptions(actor: Actor, permission: "product.create" | "product.update"): Promise<SubcategoryRow[]> {
  await allowedCategories(actor, permission);
  return listSubcategories(db());
}

function names(data: SubcategoryData) {
  return Object.fromEntries(data.names.map((n) => [n.locale, n.name]));
}

export async function createSubcategory(actor: Actor, input: SubcategoryInput): Promise<SubcategoryResult> {
  const userId = await authorizeManage(actor);
  const parsed = subcategoryInputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", field: firstIssue(parsed.error) };
  const data = parsed.data;
  if (await subcategoryNameTaken(db(), data.kind, data.names.map((n) => n.searchName), null)) return { status: "taken" };
  const id = await transaction(async (tx) => {
    const id = await insertSubcategory(tx, data);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "subcategory.created",
      entityType: "subcategory",
      entityId: id,
      after: { kind: data.kind, names: names(data), isActive: data.isActive, sortOrder: data.sortOrder },
    });
    return id;
  });
  return { status: "ok", id };
}

/** Names, order and visibility. The kind (brand or model) can't change. */
export async function updateSubcategory(actor: Actor, id: string, input: Omit<SubcategoryInput, "kind">): Promise<SubcategoryResult> {
  if (!IS_UUID.test(id)) return { status: "not_found" };
  const userId = await authorizeManage(actor, id);
  const current = await getSubcategory(db(), id);
  if (!current) return { status: "not_found" };
  const parsed = subcategoryInputSchema.safeParse({ ...input, kind: current.kind });
  if (!parsed.success) return { status: "invalid", field: firstIssue(parsed.error) };
  const data = parsed.data;
  if (await subcategoryNameTaken(db(), data.kind, data.names.map((n) => n.searchName), id)) return { status: "taken" };
  await transaction(async (tx) => {
    await updateSubcategoryRow(tx, id, data);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "subcategory.updated",
      entityType: "subcategory",
      entityId: id,
      before: { names: { fa: current.names.fa?.name, en: current.names.en?.name }, isActive: current.isActive, sortOrder: current.sortOrder },
      after: { names: names(data), isActive: data.isActive, sortOrder: data.sortOrder },
    });
  });
  return { status: "ok", id };
}

/**
 * Deletes a brand or model. Products that carried it keep everything else;
 * only the tag goes. Which products carried it is kept in the audit log.
 */
export async function deleteSubcategory(actor: Actor, id: string): Promise<SubcategoryResult> {
  if (!IS_UUID.test(id)) return { status: "not_found" };
  const userId = await authorizeManage(actor, id);
  const current = await getSubcategory(db(), id);
  if (!current) return { status: "not_found" };
  await transaction(async (tx) => {
    const productIds = await deleteSubcategoryRow(tx, id);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "subcategory.deleted",
      entityType: "subcategory",
      entityId: id,
      before: { kind: current.kind, names: { fa: current.names.fa?.name, en: current.names.en?.name }, isActive: current.isActive, productIds },
    });
  });
  return { status: "ok", id };
}

/** For the product services: whether every id names an existing sub-category. */
export async function subcategoriesExist(ids: readonly string[]): Promise<boolean> {
  const found = await existingSubcategoryIds(db(), ids);
  return ids.every((id) => found.has(id));
}
