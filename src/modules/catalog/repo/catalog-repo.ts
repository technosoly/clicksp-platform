/**
 * Database access for the catalog admin (Phase 6): categories,
 * products, variants, prices, part numbers and price approvals. Every
 * function takes a client so services can run it inside a transaction.
 */
import { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/db";
import { writeProductSubcategories } from "./subcategory-repo";
import type { CategoryData, LocalizedName, ProductDetails, ProductStatusKey, VariantDetails, VariantOptions } from "../domain/catalog-input";

type Tx = Prisma.TransactionClient;

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Text of a database error raised by a trigger or CHECK (for mapping to form errors). */
export function databaseMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Sets the acting user (and approval) for trigger-written history rows in this transaction. */
export async function setTransactionActor(tx: Tx, actorId: string | null, approvalId: string | null = null): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.actor_id', ${actorId ?? ""}, true), set_config('app.approval_id', ${approvalId ?? ""}, true)`;
}

type Names = Record<"fa" | "en", { name: string; slug: string } | undefined>;

function namesOf(rows: { locale: string; name: string; slug: string }[]): Names {
  const fa = rows.find((r) => r.locale === "fa");
  const en = rows.find((r) => r.locale === "en");
  return { fa: fa ? { name: fa.name, slug: fa.slug } : undefined, en: en ? { name: en.name, slug: en.slug } : undefined };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export interface CategoryRow {
  id: string;
  parentId: string | null;
  depth: number;
  isVehicleSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  names: Names;
  productCount: number;
}

/** Every category (not deleted), in tree order (parents before children). */
export async function listCategories(client: DbClient): Promise<CategoryRow[]> {
  const rows = await client.category.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      parentId: true,
      depth: true,
      isVehicleSystem: true,
      isActive: true,
      sortOrder: true,
      translations: { select: { locale: true, name: true, slug: true } },
      _count: { select: { products: true } },
    },
  });
  const mapped = rows.map((r) => ({
    id: r.id,
    parentId: r.parentId,
    depth: r.depth,
    isVehicleSystem: r.isVehicleSystem,
    isActive: r.isActive,
    sortOrder: r.sortOrder,
    names: namesOf(r.translations),
    productCount: r._count.products,
  }));
  return treeOrder(mapped);
}

/** Depth-first order, siblings by sort order then Persian name. */
export function treeOrder<T extends { id: string; parentId: string | null; sortOrder: number; names: Names }>(rows: T[]): T[] {
  const children = new Map<string | null, T[]>();
  const ids = new Set(rows.map((r) => r.id));
  for (const row of rows) {
    const key = row.parentId && ids.has(row.parentId) ? row.parentId : null;
    children.set(key, [...(children.get(key) ?? []), row]);
  }
  const out: T[] = [];
  const visit = (parent: string | null) => {
    const list = (children.get(parent) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || (a.names.fa?.name ?? "").localeCompare(b.names.fa?.name ?? "", "fa"),
    );
    for (const row of list) {
      out.push(row);
      visit(row.id);
    }
  };
  visit(null);
  return out;
}

export async function getCategory(client: DbClient, id: string) {
  const row = await client.category.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      parentId: true,
      depth: true,
      isVehicleSystem: true,
      isActive: true,
      sortOrder: true,
      imageMediaId: true,
      translations: { select: { locale: true, name: true, slug: true } },
    },
  });
  return row ? { ...row, names: namesOf(row.translations) } : null;
}

/** The category and all categories below it. */
export async function categoryWithDescendants(client: DbClient, id: string): Promise<string[]> {
  const rows = await client.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE t AS (
      SELECT id FROM categories WHERE id = ${id}::uuid
      UNION SELECT c.id FROM categories c JOIN t ON c.parent_id = t.id)
    SELECT id::text FROM t`;
  return rows.map((r) => r.id);
}

async function writeNames(
  tx: Tx,
  model: "categoryTranslation",
  owner: { categoryId: string },
  names: LocalizedName[],
): Promise<void> {
  const delegate = tx[model] as unknown as {
    upsert(args: unknown): Promise<unknown>;
    deleteMany(args: unknown): Promise<unknown>;
  };
  const ownerKey = Object.keys(owner)[0] as "categoryId";
  const ownerId = Object.values(owner)[0] as string;
  for (const n of names) {
    await delegate.upsert({
      where: { [`${ownerKey}_locale`]: { [ownerKey]: ownerId, locale: n.locale } },
      create: { [ownerKey]: ownerId, locale: n.locale, name: n.name, slug: n.slug, searchName: n.searchName },
      update: { name: n.name, slug: n.slug, searchName: n.searchName },
    });
  }
  // English removed in the form: drop its row (Persian is always present).
  if (!names.some((n) => n.locale === "en")) await delegate.deleteMany({ where: { [ownerKey]: ownerId, locale: "en" } });
}

export async function insertCategory(tx: Tx, data: CategoryData): Promise<string> {
  const row = await tx.category.create({
    data: { parentId: data.parentId, isVehicleSystem: data.isVehicleSystem, isActive: data.isActive, sortOrder: data.sortOrder },
    select: { id: true },
  });
  await writeNames(tx, "categoryTranslation", { categoryId: row.id }, data.names);
  return row.id;
}

export async function updateCategoryRow(tx: Tx, id: string, data: CategoryData): Promise<void> {
  await tx.category.update({
    where: { id },
    data: { parentId: data.parentId, isVehicleSystem: data.isVehicleSystem, isActive: data.isActive, sortOrder: data.sortOrder },
  });
  await writeNames(tx, "categoryTranslation", { categoryId: id }, data.names);
}

/**
 * Moves a category under another parent (null = top level) and numbers the
 * new parent's children in the given order. Ids that aren't children of
 * that parent are ignored; children not listed keep their place after them.
 * The database refuses cycles and trees deeper than allowed.
 */
export async function moveCategoryRow(tx: Tx, id: string, parentId: string | null, order: readonly string[]): Promise<void> {
  await tx.category.update({ where: { id }, data: { parentId } });
  const siblings = await tx.category.findMany({ where: { parentId, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const ids = new Set(siblings.map((s) => s.id));
  const ordered = [...order.filter((x) => ids.has(x)), ...siblings.map((s) => s.id).filter((x) => !order.includes(x))];
  for (const [index, sibling] of [...new Set(ordered)].entries()) {
    await tx.category.update({ where: { id: sibling }, data: { sortOrder: index * 10 } });
  }
}

/** What still points at a category: sub-categories, products, tax rules and staff scopes. */
export async function categoryUsage(client: DbClient, id: string) {
  const [children, products, taxRules, staffScopes] = await Promise.all([
    client.category.count({ where: { parentId: id, deletedAt: null } }),
    client.product.findMany({
      where: { OR: [{ primaryCategoryId: id }, { categories: { some: { categoryId: id } } }] },
      select: { id: true },
      take: 10_000,
    }),
    client.taxRule.count({ where: { categoryId: id } }),
    client.userRoleScope.count({ where: { categoryId: id } }),
  ]);
  return { children, productIds: products.map((p) => p.id), taxRules, staffScopes };
}

/**
 * Deletes a category that has no sub-categories. Products filed under it are
 * taken out of it (they and their other categories stay); a product whose
 * main category it was gets its next category as the main one. Its
 * translations, attribute links and any staff scopes on it go with it.
 */
export async function deleteCategoryRow(tx: Tx, id: string): Promise<void> {
  // Soft-deleted children (none are shown anywhere) would block the delete: lift them to the parent.
  const current = await tx.category.findUniqueOrThrow({ where: { id }, select: { parentId: true } });
  await tx.category.updateMany({ where: { parentId: id, deletedAt: { not: null } }, data: { parentId: current.parentId } });
  await tx.productCategory.deleteMany({ where: { categoryId: id } });
  await tx.$executeRaw`
    UPDATE products p
       SET primary_category_id = (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id = p.id ORDER BY pc.sort_order, pc.created_at LIMIT 1)
     WHERE p.primary_category_id = ${id}::uuid`;
  await tx.category.delete({ where: { id } });
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export interface ProductListRow {
  id: string;
  status: ProductStatusKey;
  faTitle: string | null;
  enTitle: string | null;
  variantId: string | null;
  sku: string | null;
  price: bigint | null;
  compareAtPrice: bigint | null;
  variantCount: number;
  categoryIds: string[];
  /** Brand and model tags (sub-categories). */
  subcategoryIds: string[];
  /** Renditions of the main photo (public, ready), for a thumbnail. */
  thumbnail: unknown;
  updatedAt: Date;
}

export const PRODUCT_PAGE_SIZE = 50;

/**
 * Products matching the filters. `allowedCategoryIds` null = every product;
 * otherwise only products whose categories (primary and extra) all lie in
 * that set, matching how authorize() checks a scoped grant.
 */
export async function listProducts(
  client: DbClient,
  filter: { search: string | null; skuSearch: string | null; status: ProductStatusKey | null; categoryId: string | null; allowedCategoryIds: string[] | null; page: number },
): Promise<{ rows: ProductListRow[]; hasMore: boolean }> {
  const conditions: Prisma.Sql[] = [Prisma.sql`p.deleted_at IS NULL`];
  if (filter.status) conditions.push(Prisma.sql`p.status = ${filter.status}::product_status`);
  if (filter.categoryId) {
    conditions.push(Prisma.sql`(p.primary_category_id = ${filter.categoryId}::uuid
      OR EXISTS (SELECT 1 FROM product_categories pc WHERE pc.product_id = p.id AND pc.category_id = ${filter.categoryId}::uuid))`);
  }
  if (filter.allowedCategoryIds) {
    const allowed = filter.allowedCategoryIds;
    conditions.push(Prisma.sql`p.primary_category_id = ANY(${allowed}::uuid[])
      AND NOT EXISTS (SELECT 1 FROM product_categories pc WHERE pc.product_id = p.id AND NOT (pc.category_id = ANY(${allowed}::uuid[])))`);
  }
  if (filter.search || filter.skuSearch) {
    const like = `%${(filter.search ?? "").replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const skuLike = `%${(filter.skuSearch ?? "").replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(Prisma.sql`(
      (${filter.search !== null && filter.search !== ""} AND EXISTS (SELECT 1 FROM product_translations t WHERE t.product_id = p.id AND t.search_title LIKE ${like}))
      OR (${filter.skuSearch !== null && filter.skuSearch !== ""} AND (
        EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.deleted_at IS NULL AND v.sku_normalized LIKE ${skuLike})
        OR EXISTS (SELECT 1 FROM product_identifiers i WHERE i.product_id = p.id AND i.normalized_value LIKE ${skuLike}))))`);
  }
  const offset = (filter.page - 1) * PRODUCT_PAGE_SIZE;
  const rows = await client.$queryRaw<
    {
      id: string;
      status: ProductStatusKey;
      fa_title: string | null;
      en_title: string | null;
      variant_id: string | null;
      sku: string | null;
      price: bigint | null;
      compare_at_price: bigint | null;
      variant_count: number;
      category_ids: string[] | null;
      subcategory_ids: string[] | null;
      thumbnail: unknown;
      updated_at: Date;
    }[]
  >`
    SELECT p.id::text, p.status::text AS status,
           (SELECT title FROM product_translations WHERE product_id = p.id AND locale = 'fa') AS fa_title,
           (SELECT title FROM product_translations WHERE product_id = p.id AND locale = 'en') AS en_title,
           v.id::text AS variant_id, v.sku, v.price, v.compare_at_price,
           (SELECT count(*)::int FROM product_variants x WHERE x.product_id = p.id AND x.deleted_at IS NULL) AS variant_count,
           ARRAY(SELECT pc.category_id::text FROM product_categories pc WHERE pc.product_id = p.id ORDER BY pc.sort_order) AS category_ids,
           ARRAY(SELECT ps.subcategory_id::text FROM product_subcategories ps WHERE ps.product_id = p.id) AS subcategory_ids,
           (SELECT m.renditions FROM product_images i JOIN media_library m ON m.id = i.media_id
             WHERE i.product_id = p.id AND m.kind = 'image' AND m.status = 'ready' AND m.visibility = 'public' AND m.deleted_at IS NULL
             ORDER BY i.is_primary DESC, i.sort_order LIMIT 1) AS thumbnail,
           p.updated_at
      FROM products p
      LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_default AND v.deleted_at IS NULL
     WHERE ${Prisma.join(conditions, " AND ")}
     ORDER BY p.updated_at DESC, p.id DESC
     LIMIT ${PRODUCT_PAGE_SIZE + 1} OFFSET ${offset}`;
  return {
    rows: rows.slice(0, PRODUCT_PAGE_SIZE).map((r) => ({
      id: r.id,
      status: r.status,
      faTitle: r.fa_title,
      enTitle: r.en_title,
      variantId: r.variant_id,
      sku: r.sku,
      price: r.price,
      compareAtPrice: r.compare_at_price,
      variantCount: r.variant_count,
      categoryIds: r.category_ids ?? [],
      subcategoryIds: r.subcategory_ids ?? [],
      thumbnail: r.thumbnail,
      updatedAt: r.updated_at,
    })),
    hasMore: rows.length > PRODUCT_PAGE_SIZE,
  };
}

/** The product's categories: its primary category and every extra one. */
export async function productCategoryIds(client: DbClient, productId: string): Promise<string[] | null> {
  const product = await client.product.findFirst({
    where: { id: productId, deletedAt: null },
    select: { primaryCategoryId: true, categories: { select: { categoryId: true } } },
  });
  if (!product) return null;
  return [...new Set([product.primaryCategoryId, ...product.categories.map((c) => c.categoryId)].filter((v): v is string => v !== null))];
}

export async function getProductDetail(client: DbClient, productId: string) {
  return client.product.findFirst({
    where: { id: productId, deletedAt: null },
    select: {
      id: true,
      status: true,
      primaryCategoryId: true,
      warrantyMonths: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      translations: { select: { locale: true, title: true, slug: true, shortDescription: true } },
      categories: { select: { categoryId: true }, orderBy: { sortOrder: "asc" } },
      subcategories: { select: { subcategoryId: true } },
      variants: {
        where: { deletedAt: null },
        orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          sku: true,
          isDefault: true,
          price: true,
          compareAtPrice: true,
          costPrice: true,
          weightGrams: true,
          lengthMm: true,
          widthMm: true,
          heightMm: true,
          minOrderQty: true,
          maxOrderQty: true,
          isActive: true,
          colorHex: true,
          sortOrder: true,
          translations: { select: { locale: true, modelName: true, colorName: true } },
        },
      },
      identifiers: {
        orderBy: [{ type: "asc" }, { createdAt: "asc" }],
        select: { id: true, type: true, value: true, brandId: true, variantId: true },
      },
    },
  });
}

async function writeProductTexts(tx: Tx, productId: string, details: ProductDetails): Promise<void> {
  for (const t of details.texts) {
    await tx.productTranslation.upsert({
      where: { productId_locale: { productId, locale: t.locale } },
      create: { productId, locale: t.locale, title: t.title, slug: t.slug, shortDescription: t.shortDescription, searchTitle: t.searchTitle },
      update: { title: t.title, slug: t.slug, shortDescription: t.shortDescription, searchTitle: t.searchTitle },
    });
  }
  if (!details.texts.some((t) => t.locale === "en")) await tx.productTranslation.deleteMany({ where: { productId, locale: "en" } });
  await tx.productCategory.deleteMany({ where: { productId, categoryId: { notIn: details.categoryIds } } });
  for (const [index, categoryId] of details.categoryIds.entries()) {
    await tx.productCategory.upsert({
      where: { productId_categoryId: { productId, categoryId } },
      create: { productId, categoryId, sortOrder: index },
      update: { sortOrder: index },
    });
  }
  // Brand and model tags: null leaves them as they are.
  if (details.subcategoryIds) await writeProductSubcategories(tx, productId, details.subcategoryIds);
}

/** A new draft product with its default variant (price as given, 0 = not priced yet). */
export async function insertProduct(
  tx: Tx,
  input: { details: ProductDetails; sku: { sku: string; skuNormalized: string }; price: bigint; compareAtPrice: bigint | null; actorId: string },
): Promise<{ productId: string; variantId: string }> {
  const product = await tx.product.create({
    data: {
      status: "draft",
      primaryCategoryId: input.details.primaryCategoryId,
      warrantyMonths: input.details.warrantyMonths,
      createdById: input.actorId,
      updatedById: input.actorId,
    },
    select: { id: true },
  });
  await writeProductTexts(tx, product.id, input.details);
  const variant = await tx.productVariant.create({
    data: {
      productId: product.id,
      sku: input.sku.sku,
      skuNormalized: input.sku.skuNormalized,
      isDefault: true,
      price: input.price,
      compareAtPrice: input.compareAtPrice,
    },
    select: { id: true },
  });
  return { productId: product.id, variantId: variant.id };
}

export async function updateProductRow(tx: Tx, productId: string, details: ProductDetails, actorId: string): Promise<void> {
  await tx.product.update({
    where: { id: productId },
    data: { primaryCategoryId: details.primaryCategoryId, warrantyMonths: details.warrantyMonths, updatedById: actorId },
  });
  await writeProductTexts(tx, productId, details);
}

export async function setProductStatusRow(tx: Tx, productId: string, status: ProductStatusKey, actorId: string, now: Date): Promise<void> {
  const current = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { publishedAt: true } });
  await tx.product.update({
    where: { id: productId },
    data: { status, updatedById: actorId, publishedAt: status === "active" ? (current.publishedAt ?? now) : current.publishedAt },
  });
}

export async function insertVariant(tx: Tx, productId: string, details: VariantDetails): Promise<string> {
  const row = await tx.productVariant.create({
    data: {
      productId,
      sku: details.sku.sku,
      skuNormalized: details.sku.skuNormalized,
      isDefault: false,
      price: 0n,
      weightGrams: details.weightGrams,
      lengthMm: details.lengthMm,
      widthMm: details.widthMm,
      heightMm: details.heightMm,
      minOrderQty: details.minOrderQty,
      maxOrderQty: details.maxOrderQty,
      isActive: details.isActive,
    },
    select: { id: true },
  });
  return row.id;
}

export async function updateVariantRow(tx: Tx, variantId: string, details: VariantDetails): Promise<void> {
  await tx.productVariant.update({
    where: { id: variantId },
    data: {
      sku: details.sku.sku,
      skuNormalized: details.sku.skuNormalized,
      weightGrams: details.weightGrams,
      lengthMm: details.lengthMm,
      widthMm: details.widthMm,
      heightMm: details.heightMm,
      minOrderQty: details.minOrderQty,
      maxOrderQty: details.maxOrderQty,
      isActive: details.isActive,
    },
  });
}

/** Writes a variant's model / colour (both languages) and swatch. */
export async function writeVariantOptions(tx: Tx, variantId: string, options: VariantOptions): Promise<void> {
  await tx.productVariant.update({ where: { id: variantId }, data: { colorHex: options.colorHex } });
  for (const locale of ["fa", "en"] as const) {
    const n = options.names[locale];
    if (n.modelName || n.colorName) {
      await tx.productVariantTranslation.upsert({
        where: { variantId_locale: { variantId, locale } },
        create: { variantId, locale, modelName: n.modelName, colorName: n.colorName },
        update: { modelName: n.modelName, colorName: n.colorName },
      });
    } else {
      await tx.productVariantTranslation.deleteMany({ where: { variantId, locale } });
    }
  }
}

/** A new variant with its price (0 = not priced yet) after the product's others. */
export async function insertOptionVariant(tx: Tx, productId: string, input: { sku: { sku: string; skuNormalized: string }; price: bigint; compareAtPrice: bigint | null; isActive: boolean }): Promise<string> {
  const agg = await tx.productVariant.aggregate({ where: { productId }, _max: { sortOrder: true } });
  const row = await tx.productVariant.create({
    data: {
      productId,
      sku: input.sku.sku,
      skuNormalized: input.sku.skuNormalized,
      isDefault: false,
      price: input.price,
      compareAtPrice: input.compareAtPrice,
      isActive: input.isActive,
      sortOrder: (agg._max.sortOrder ?? 0) + 1,
    },
    select: { id: true },
  });
  return row.id;
}

export async function setVariantActiveRow(tx: Tx, variantId: string, isActive: boolean): Promise<void> {
  await tx.productVariant.update({ where: { id: variantId }, data: { isActive } });
}

/** Soft-deletes a variant that isn't the product's main one (orders keep their snapshot). */
export async function softDeleteVariantRow(tx: Tx, variantId: string): Promise<boolean> {
  const { count } = await tx.productVariant.updateMany({ where: { id: variantId, isDefault: false, deletedAt: null }, data: { deletedAt: new Date(), isActive: false } });
  return count === 1;
}

/** SKUs (normalized) already used, to suggest the next free one. */
export async function skusTaken(client: DbClient, normalized: readonly string[]): Promise<Set<string>> {
  const rows = await client.productVariant.findMany({ where: { skuNormalized: { in: [...normalized] }, deletedAt: null }, select: { skuNormalized: true } });
  return new Set(rows.map((r) => r.skuNormalized));
}

export async function getVariant(client: DbClient, variantId: string) {
  return client.productVariant.findFirst({
    where: { id: variantId, deletedAt: null, product: { deletedAt: null } },
    select: { id: true, productId: true, sku: true, isDefault: true, isActive: true, price: true, compareAtPrice: true, costPrice: true },
  });
}

/**
 * Sets a variant's price. The database trigger writes the history row with
 * the transaction's actor (and approval), so callers set those first.
 */
export async function setVariantPriceRow(tx: Tx, variantId: string, price: bigint, compareAtPrice: bigint | null): Promise<void> {
  await tx.productVariant.update({ where: { id: variantId }, data: { price, compareAtPrice } });
}

/**
 * Sets a variant's price only if it still has the given price and
 * compare-at price (checked by the UPDATE itself, so a concurrent change
 * cannot be overwritten). Returns false when nothing matched.
 */
export async function setVariantPriceIfUnchanged(
  tx: Tx,
  variantId: string,
  previous: { price: bigint; compareAtPrice: bigint | null },
  next: { price: bigint; compareAtPrice: bigint | null },
): Promise<boolean> {
  const { count } = await tx.productVariant.updateMany({
    where: { id: variantId, deletedAt: null, price: previous.price, compareAtPrice: previous.compareAtPrice },
    data: { price: next.price, compareAtPrice: next.compareAtPrice },
  });
  return count === 1;
}

export async function setVariantCostRow(tx: Tx, variantId: string, costPrice: bigint | null): Promise<void> {
  await tx.productVariant.update({ where: { id: variantId }, data: { costPrice } });
}

export async function priceHistory(client: DbClient, variantId: string, limit = 20) {
  const rows = await client.productPrice.findMany({
    where: { variantId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    select: {
      id: true,
      price: true,
      compareAtPrice: true,
      createdAt: true,
      approvalId: true,
      changedBy: { select: { username: true, name: true } },
    },
  });
  return rows;
}

export async function insertIdentifier(
  tx: Tx,
  productId: string,
  input: { type: string; value: string; normalizedValue: string; brandId: string | null },
): Promise<string> {
  const row = await tx.productIdentifier.create({
    data: {
      productId,
      type: input.type as "oem",
      value: input.value,
      normalizedValue: input.normalizedValue,
      brandId: input.brandId,
    },
    select: { id: true },
  });
  return row.id;
}

export async function deleteIdentifierRow(tx: Tx, productId: string, identifierId: string) {
  const row = await tx.productIdentifier.findFirst({ where: { id: identifierId, productId }, select: { type: true, value: true } });
  if (!row) return null;
  await tx.productIdentifier.delete({ where: { id: identifierId } });
  return row;
}

// ---------------------------------------------------------------------------
// Price approvals
// ---------------------------------------------------------------------------

export const PRICE_APPROVAL_ACTION = "price.update";

export interface PricePayload {
  variantId: string;
  productId: string;
  price: string;
  compareAtPrice: string | null;
  /** Price when the request was made; the change fails if it moved since. */
  previousPrice: string;
  previousCompareAtPrice: string | null;
}

export async function insertPriceApproval(tx: Tx, input: { payload: PricePayload; requestedById: string; expiresAt: Date }): Promise<string> {
  const row = await tx.adminApproval.create({
    data: {
      action: PRICE_APPROVAL_ACTION,
      entityType: "product_variant",
      entityId: input.payload.variantId,
      payload: input.payload as unknown as Prisma.InputJsonValue,
      requestedById: input.requestedById,
      expiresAt: input.expiresAt,
    },
    select: { id: true },
  });
  return row.id;
}

export async function pendingApprovalFor(client: DbClient, variantId: string, now: Date) {
  return client.adminApproval.findFirst({
    where: { action: PRICE_APPROVAL_ACTION, entityId: variantId, status: "pending", expiresAt: { gt: now } },
    select: { id: true, requestedById: true },
  });
}

export async function listPriceApprovals(
  client: DbClient,
  filter: { status: "pending" | "decided"; requestedById: string | null; allowedCategoryIds: string[] | null; now: Date },
) {
  const rows = await client.adminApproval.findMany({
    where: {
      action: PRICE_APPROVAL_ACTION,
      ...(filter.status === "pending" ? { status: "pending", expiresAt: { gt: filter.now } } : { NOT: { status: "pending" } }),
      ...(filter.requestedById ? { requestedById: filter.requestedById } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      status: true,
      payload: true,
      entityId: true,
      decisionNote: true,
      decidedAt: true,
      createdAt: true,
      expiresAt: true,
      error: true,
      requestedById: true,
      requestedBy: { select: { username: true, name: true } },
      decidedBy: { select: { username: true, name: true } },
    },
  });
  const variantIds = rows.map((r) => r.entityId).filter((v): v is string => v !== null);
  const variants = await client.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: {
      id: true,
      sku: true,
      price: true,
      product: {
        select: {
          id: true,
          primaryCategoryId: true,
          categories: { select: { categoryId: true } },
          translations: { where: { locale: "fa" }, select: { title: true } },
        },
      },
    },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  return rows
    .map((r) => {
      const v = r.entityId ? byId.get(r.entityId) : undefined;
      const categoryIds = v ? [v.product.primaryCategoryId, ...v.product.categories.map((c) => c.categoryId)].filter((c): c is string => c !== null) : [];
      return {
        ...r,
        payload: r.payload as unknown as PricePayload,
        variant: v ? { id: v.id, sku: v.sku, currentPrice: v.price, productId: v.product.id, title: v.product.translations[0]?.title ?? null, categoryIds } : null,
      };
    })
    .filter((r) => !filter.allowedCategoryIds || (r.variant && r.variant.categoryIds.every((c) => filter.allowedCategoryIds!.includes(c))));
}

export async function getApproval(client: DbClient, approvalId: string) {
  const row = await client.adminApproval.findUnique({
    where: { id: approvalId },
    select: { id: true, action: true, status: true, payload: true, entityId: true, requestedById: true, expiresAt: true },
  });
  return row ? { ...row, payload: row.payload as unknown as PricePayload } : null;
}

/** Records a decision on a pending request; false when someone else decided it first. */
export async function decideApprovalRow(
  tx: Tx,
  approvalId: string,
  decision: { status: "approved" | "rejected" | "cancelled" | "expired"; decidedById: string | null; note: string | null; at: Date },
): Promise<boolean> {
  const result = await tx.adminApproval.updateMany({
    where: { id: approvalId, status: "pending" },
    data: {
      status: decision.status,
      decidedById: decision.decidedById,
      decidedAt: decision.decidedById ? decision.at : null,
      decisionNote: decision.note,
    },
  });
  return result.count === 1;
}

export async function finishApprovalRow(tx: Tx, approvalId: string, outcome: { status: "executed" | "failed"; error: string | null; at: Date }): Promise<void> {
  await tx.adminApproval.update({
    where: { id: approvalId },
    data: { status: outcome.status, executedAt: outcome.status === "executed" ? outcome.at : null, error: outcome.error },
  });
}

// ---------------------------------------------------------------------------
// Product images
// ---------------------------------------------------------------------------

export interface ImageAlt {
  fa: string;
  en?: string;
}

export async function listProductImages(client: DbClient, productId: string) {
  const rows = await client.productImage.findMany({
    where: { productId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, mediaId: true, alt: true, isPrimary: true, sortOrder: true, variantId: true, media: { select: { kind: true } } },
  });
  return rows.map((r) => ({ id: r.id, mediaId: r.mediaId, isPrimary: r.isPrimary, sortOrder: r.sortOrder, variantId: r.variantId, kind: r.media.kind, alt: r.alt as unknown as ImageAlt }));
}

export async function getProductImage(client: DbClient, productId: string, imageId: string) {
  const row = await client.productImage.findFirst({
    where: { id: imageId, productId },
    select: { id: true, mediaId: true, alt: true, isPrimary: true, sortOrder: true, variantId: true, media: { select: { kind: true } } },
  });
  return row ? { id: row.id, mediaId: row.mediaId, isPrimary: row.isPrimary, sortOrder: row.sortOrder, variantId: row.variantId, kind: row.media.kind, alt: row.alt as unknown as ImageAlt } : null;
}

/** Adds an image at the end; the first image of a product becomes its main one. */
export async function insertProductImage(tx: Tx, productId: string, mediaId: string, alt: ImageAlt, limit: number, isVideo = false): Promise<string | null> {
  // Serialize additions for this product so order, the limit and the main image stay consistent.
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
  const agg = await tx.productImage.aggregate({ where: { productId }, _max: { sortOrder: true }, _count: { _all: true } });
  if (agg._count._all >= limit) return null;
  const row = await tx.productImage.create({
    data: {
      productId,
      mediaId,
      alt: alt as unknown as Prisma.InputJsonValue,
      // The main photo is always a photo: a video never takes that place.
      isPrimary: !isVideo && (await tx.productImage.count({ where: { productId, isPrimary: true } })) === 0,
      sortOrder: (agg._max.sortOrder ?? -1) + 1,
    },
    select: { id: true },
  });
  return row.id;
}

export async function updateProductImageAlt(tx: Tx, imageId: string, alt: ImageAlt): Promise<void> {
  await tx.productImage.update({ where: { id: imageId }, data: { alt: alt as unknown as Prisma.InputJsonValue } });
}

export async function setPrimaryProductImage(tx: Tx, productId: string, imageId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
  await tx.productImage.updateMany({ where: { productId, isPrimary: true }, data: { isPrimary: false } });
  await tx.productImage.update({ where: { id: imageId }, data: { isPrimary: true } });
}

/** Swaps an image with its neighbour in display order. Returns false at either end. */
export async function moveProductImage(tx: Tx, productId: string, imageId: string, direction: "up" | "down"): Promise<boolean> {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
  const rows = await tx.productImage.findMany({
    where: { productId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  const index = rows.findIndex((r) => r.id === imageId);
  const other = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || other < 0 || other >= rows.length) return false;
  [rows[index], rows[other]] = [rows[other]!, rows[index]!];
  // Renumber 0..n so the order is always well defined.
  for (const [i, r] of rows.entries()) await tx.productImage.update({ where: { id: r.id }, data: { sortOrder: i } });
  return true;
}

/** Removes an image; when it was the main one, the next image takes over. */
export async function deleteProductImage(tx: Tx, productId: string, imageId: string): Promise<string | null> {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
  const row = await tx.productImage.findFirst({ where: { id: imageId, productId }, select: { mediaId: true, isPrimary: true } });
  if (!row) return null;
  await tx.productImage.delete({ where: { id: imageId } });
  if (row.isPrimary) {
    const next = await tx.productImage.findFirst({ where: { productId, media: { kind: "image" } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
    if (next) await tx.productImage.update({ where: { id: next.id }, data: { isPrimary: true } });
  }
  return row.mediaId;
}

/**
 * Makes `imageId` the photo of `variantId` (or clears it with null). A photo
 * belongs to at most one version, so it leaves any version it had before; the
 * version's earlier photos go back to the whole product. Returns the image
 * ids the version had before.
 */
export async function setVariantImageRow(tx: Tx, productId: string, variantId: string, imageId: string | null): Promise<string[]> {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
  const before = await tx.productImage.findMany({ where: { productId, variantId }, select: { id: true } });
  await tx.productImage.updateMany({ where: { productId, variantId }, data: { variantId: null } });
  if (imageId) await tx.productImage.updateMany({ where: { id: imageId, productId }, data: { variantId } });
  return before.map((r) => r.id);
}

// ---------------------------------------------------------------------------
// Category pictures
// ---------------------------------------------------------------------------


/** Sets (or clears) a category's picture; returns the previous media id. */
export async function setCategoryImageRow(tx: Tx, categoryId: string, mediaId: string | null): Promise<string | null> {
  const [row] = await tx.$queryRaw<{ image_media_id: string | null }[]>`SELECT image_media_id FROM categories WHERE id = ${categoryId}::uuid FOR UPDATE`;
  await tx.category.update({ where: { id: categoryId }, data: { imageMediaId: mediaId } });
  return row?.image_media_id ?? null;
}
