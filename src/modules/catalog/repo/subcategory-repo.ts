/**
 * Database access for sub-categories (brand and model tags on products).
 * Every function takes a client so services can run it inside a transaction.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/db";
import type { SubcategoryData, SubcategoryKindKey } from "../domain/catalog-input";

type Tx = Prisma.TransactionClient;

type Names = Record<"fa" | "en", { name: string } | undefined>;

export interface SubcategoryRow {
  id: string;
  kind: SubcategoryKindKey;
  sortOrder: number;
  isActive: boolean;
  names: Names;
  productCount: number;
}

const rowSelect = {
  id: true,
  kind: true,
  sortOrder: true,
  isActive: true,
  translations: { select: { locale: true, name: true } },
  _count: { select: { products: true } },
} as const;

function toRow(r: { id: string; kind: SubcategoryKindKey; sortOrder: number; isActive: boolean; translations: { locale: string; name: string }[]; _count: { products: number } }): SubcategoryRow {
  const fa = r.translations.find((t) => t.locale === "fa");
  const en = r.translations.find((t) => t.locale === "en");
  return {
    id: r.id,
    kind: r.kind,
    sortOrder: r.sortOrder,
    isActive: r.isActive,
    names: { fa: fa ? { name: fa.name } : undefined, en: en ? { name: en.name } : undefined },
    productCount: r._count.products,
  };
}

/** Every sub-category, by kind, then sort order, then Persian name. */
export async function listSubcategories(client: DbClient, opts: { activeOnly?: boolean } = {}): Promise<SubcategoryRow[]> {
  const rows = await client.subcategory.findMany({
    where: opts.activeOnly ? { isActive: true } : undefined,
    orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    take: 2000,
    select: rowSelect,
  });
  return rows
    .map(toRow)
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || (a.names.fa?.name ?? "").localeCompare(b.names.fa?.name ?? "", "fa"));
}

export async function getSubcategory(client: DbClient, id: string): Promise<SubcategoryRow | null> {
  const row = await client.subcategory.findUnique({ where: { id }, select: rowSelect });
  return row ? toRow(row) : null;
}

/** Whether another sub-category of this kind already has one of these (search-normalized) names. */
export async function subcategoryNameTaken(client: DbClient, kind: SubcategoryKindKey, searchNames: readonly string[], exceptId: string | null): Promise<boolean> {
  const found = await client.subcategoryTranslation.findFirst({
    where: { searchName: { in: [...searchNames] }, subcategory: { kind, ...(exceptId ? { id: { not: exceptId } } : {}) } },
    select: { id: true },
  });
  return found !== null;
}

async function writeNames(tx: Tx, subcategoryId: string, names: SubcategoryData["names"]): Promise<void> {
  for (const n of names) {
    await tx.subcategoryTranslation.upsert({
      where: { subcategoryId_locale: { subcategoryId, locale: n.locale } },
      create: { subcategoryId, locale: n.locale, name: n.name, searchName: n.searchName },
      update: { name: n.name, searchName: n.searchName },
    });
  }
  // English removed in the form: drop its row (Persian is always present).
  if (!names.some((n) => n.locale === "en")) await tx.subcategoryTranslation.deleteMany({ where: { subcategoryId, locale: "en" } });
}

export async function insertSubcategory(tx: Tx, data: SubcategoryData): Promise<string> {
  const row = await tx.subcategory.create({ data: { kind: data.kind, isActive: data.isActive, sortOrder: data.sortOrder }, select: { id: true } });
  await writeNames(tx, row.id, data.names);
  return row.id;
}

/** Names, order and visibility; the kind is fixed once created. */
export async function updateSubcategoryRow(tx: Tx, id: string, data: SubcategoryData): Promise<void> {
  await tx.subcategory.update({ where: { id }, data: { isActive: data.isActive, sortOrder: data.sortOrder } });
  await writeNames(tx, id, data.names);
}

/** Deletes a sub-category and its tags on products (the products stay). Returns the products that carried it. */
export async function deleteSubcategoryRow(tx: Tx, id: string): Promise<string[]> {
  const tagged = await tx.productSubcategory.findMany({ where: { subcategoryId: id }, select: { productId: true }, take: 10_000 });
  await tx.subcategory.delete({ where: { id } });
  return tagged.map((t) => t.productId);
}

/** The ids among these that exist. */
export async function existingSubcategoryIds(client: DbClient, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await client.subcategory.findMany({ where: { id: { in: [...ids] } }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

export async function productSubcategoryIds(client: DbClient, productId: string): Promise<string[]> {
  const rows = await client.productSubcategory.findMany({ where: { productId }, select: { subcategoryId: true } });
  return rows.map((r) => r.subcategoryId);
}

/** Makes the product carry exactly these sub-categories. */
export async function writeProductSubcategories(tx: Tx, productId: string, ids: readonly string[]): Promise<void> {
  await tx.productSubcategory.deleteMany({ where: { productId, subcategoryId: { notIn: [...ids] } } });
  if (ids.length > 0) {
    await tx.productSubcategory.createMany({ data: ids.map((subcategoryId) => ({ productId, subcategoryId })), skipDuplicates: true });
  }
}
