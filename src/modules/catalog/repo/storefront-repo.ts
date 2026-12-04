/**
 * Read-only queries for the public storefront. Only published products
 * (status active, not deleted, with an active priced default variant), active
 * categories, and public ready images are ever returned, and only
 * the fields customers see: never costs, internal notes or who changed what.
 */
import { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/db";
import type { Rendition } from "@/modules/media/domain/image-rules";

const publicImage = { where: { kind: "image", visibility: "public", status: "ready", deletedAt: null } } as const;
const mediaSelect = { select: { renditions: true, kind: true, visibility: true, status: true, deletedAt: true } } as const;

type MediaRow = { renditions: Prisma.JsonValue; kind: string; visibility: string; status: string; deletedAt: Date | null } | null;

/** Renditions of a public, ready image; [] (placeholder) otherwise. */
export function servableRenditions(media: MediaRow): Rendition[] {
  if (!media || media.kind !== "image" || media.visibility !== "public" || media.status !== "ready" || media.deletedAt) return [];
  return Array.isArray(media.renditions) ? (media.renditions as unknown as Rendition[]) : [];
}

/** What makes a product visible in the shop. */
export const PUBLISHED: Prisma.ProductWhereInput = {
  status: "active",
  deletedAt: null,
  variants: { some: { isDefault: true, isActive: true, deletedAt: null, price: { gt: 0n } } },
};

const nameSelect = { select: { locale: true, name: true, slug: true } } as const;

/** Versions (colour, model) a product card can switch between. */
export const CARD_VARIANTS = 8;

export const productCardSelect = {
  id: true,
  translations: { select: { locale: true, title: true, slug: true } },
  /**
   * The versions on sale (the main one first), so the card can switch colour
   * or model in place; each with its own first photo, if it has one.
   */
  variants: {
    where: { isActive: true, deletedAt: null, price: { gt: 0n } },
    orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { sku: "asc" }],
    take: CARD_VARIANTS,
    select: {
      id: true,
      sku: true,
      isDefault: true,
      price: true,
      compareAtPrice: true,
      minOrderQty: true,
      maxOrderQty: true,
      colorHex: true,
      translations: { select: { locale: true, modelName: true, colorName: true } },
      images: {
        where: { media: publicImage.where },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        take: 1,
        select: { alt: true, media: mediaSelect },
      },
    },
  },
  /** How many versions are on sale (the card shows at most CARD_VARIANTS of them). */
  _count: { select: { variants: { where: { isActive: true, deletedAt: null, price: { gt: 0n } } } } },
  images: {
    where: { media: publicImage.where },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    take: 1,
    select: { alt: true, media: mediaSelect },
  },
} satisfies Prisma.ProductSelect;

export type ProductCardRow = Prisma.ProductGetPayload<{ select: typeof productCardSelect }>;

// Categories ---------------------------------------------------------------------

export async function topCategories(client: DbClient, take?: number) {
  return client.category.findMany({
    where: { parentId: null, isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take,
    select: { id: true, isVehicleSystem: true, translations: nameSelect, image: mediaSelect },
  });
}

/** Active root categories with their active children, for the phone categories sheet (bounded). */
export async function menuCategories(client: DbClient) {
  return client.category.findMany({
    where: { parentId: null, isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: 24,
    select: {
      id: true,
      translations: nameSelect,
      image: mediaSelect,
      children: {
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        take: 12,
        select: { id: true, translations: nameSelect },
      },
    },
  });
}

export async function categoryBySlug(client: DbClient, slug: string) {
  const rows = await client.categoryTranslation.findMany({
    where: { slug, category: { isActive: true, deletedAt: null } },
    select: { locale: true, categoryId: true },
  });
  return rows;
}

export async function categoryForShop(client: DbClient, id: string) {
  return client.category.findFirst({
    where: { id, isActive: true, deletedAt: null },
    select: {
      id: true,
      parentId: true,
      translations: nameSelect,
      image: mediaSelect,
      children: {
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, translations: nameSelect, image: mediaSelect },
      },
    },
  });
}

export async function categoryCrumb(client: DbClient, id: string) {
  return client.category.findUnique({ where: { id }, select: { id: true, parentId: true, isActive: true, deletedAt: true, translations: nameSelect } });
}

/** Whether the category and every category above it are active and not deleted. */
export async function categoryChainActive(client: DbClient, id: string): Promise<boolean> {
  const rows = await client.$queryRaw<{ ok: boolean | null }[]>`
    WITH RECURSIVE up AS (
      SELECT parent_id, (is_active AND deleted_at IS NULL) AS ok, 0 AS depth FROM categories WHERE id = ${id}::uuid
      UNION ALL
      SELECT c.parent_id, (c.is_active AND c.deleted_at IS NULL), up.depth + 1
        FROM categories c JOIN up ON c.id = up.parent_id
       WHERE up.depth < 32
    )
    SELECT bool_and(ok) AS ok FROM up`;
  return rows[0]?.ok === true;
}

/** A category and every active category below it. */
export async function categoryWithDescendants(client: DbClient, id: string): Promise<string[]> {
  const rows = await client.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE tree AS (
      SELECT id FROM categories WHERE id = ${id}::uuid AND is_active AND deleted_at IS NULL
      UNION
      SELECT c.id FROM categories c JOIN tree t ON c.parent_id = t.id WHERE c.is_active AND c.deleted_at IS NULL
    )
    SELECT id FROM tree`;
  return rows.map((r) => r.id);
}

// Products -----------------------------------------------------------------------

export async function productCards(client: DbClient, where: Prisma.ProductWhereInput, skip: number, take: number) {
  const filter: Prisma.ProductWhereInput = { AND: [PUBLISHED, where] };
  const [rows, total] = await Promise.all([
    client.product.findMany({ where: filter, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], skip, take, select: productCardSelect }),
    client.product.count({ where: filter }),
  ]);
  return { rows, total };
}

export type ShopSortKey = "newest" | "price_asc" | "price_desc";

/**
 * One page of published product ids for the shop's filters, in the asked
 * order, and how many there are in all. Prices are those of the main version
 * (what the card shows). Each group is a set of category ids; a product must
 * be in at least one category of every group. Every value is a bound
 * parameter; the sort only picks one of three fixed ORDER BY clauses.
 */
export async function filteredProductIds(
  client: DbClient,
  filter: { minPrice: bigint | null; maxPrice: bigint | null; groups: readonly (readonly string[])[]; sort: ShopSortKey; skip: number; take: number },
) {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`p.status = 'active' AND p.deleted_at IS NULL AND d.is_active AND d.price > 0`,
  ];
  if (filter.minPrice !== null) conditions.push(Prisma.sql`d.price >= ${filter.minPrice}`);
  if (filter.maxPrice !== null) conditions.push(Prisma.sql`d.price <= ${filter.maxPrice}`);
  for (const group of filter.groups) {
    conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM product_categories pc WHERE pc.product_id = p.id AND pc.category_id = ANY(${[...group]}::uuid[]))`);
  }
  const where = Prisma.join(conditions, " AND ");
  const order =
    filter.sort === "price_asc"
      ? Prisma.sql`d.price ASC, p.published_at DESC NULLS LAST, p.id DESC`
      : filter.sort === "price_desc"
        ? Prisma.sql`d.price DESC, p.published_at DESC NULLS LAST, p.id DESC`
        : Prisma.sql`p.published_at DESC NULLS LAST, p.id DESC`;
  const from = Prisma.sql`FROM products p JOIN product_variants d ON d.product_id = p.id AND d.is_default AND d.deleted_at IS NULL`;
  const [rows, count] = await Promise.all([
    client.$queryRaw<{ id: string }[]>`SELECT p.id ${from} WHERE ${where} ORDER BY ${order} OFFSET ${filter.skip} LIMIT ${filter.take}`,
    client.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n ${from} WHERE ${where}`,
  ]);
  return { ids: rows.map((r) => r.id), total: Number(count[0]?.n ?? 0n) };
}

/** Lowest and highest main-version price among published products; null when there are none. */
export async function publishedPriceRange(client: DbClient): Promise<{ min: bigint; max: bigint } | null> {
  const rows = await client.$queryRaw<{ min: bigint | null; max: bigint | null }[]>`
    SELECT min(d.price) AS min, max(d.price) AS max
      FROM products p JOIN product_variants d ON d.product_id = p.id AND d.is_default AND d.deleted_at IS NULL
     WHERE p.status = 'active' AND p.deleted_at IS NULL AND d.is_active AND d.price > 0`;
  const row = rows[0];
  return row?.min != null && row.max != null ? { min: row.min, max: row.max } : null;
}

/**
 * Active categories whose name (in any language, search-normalized) starts
 * with one of the prefixes, shallowest first, with their active children:
 * the "brand" and "model" categories the shop filters by.
 */
export async function categoriesNamed(client: DbClient, prefixes: readonly string[]) {
  return client.category.findMany({
    where: { isActive: true, deletedAt: null, translations: { some: { OR: prefixes.map((p) => ({ searchName: { startsWith: p } })) } } },
    orderBy: [{ depth: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    take: 5,
    select: {
      id: true,
      translations: { select: { locale: true, name: true, searchName: true } },
      children: {
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        take: 100,
        select: { id: true, translations: nameSelect },
      },
    },
  });
}

export async function productIdBySlug(client: DbClient, slug: string) {
  return client.productTranslation.findMany({ where: { slug, product: PUBLISHED }, select: { locale: true, productId: true } });
}

export async function productForShop(client: DbClient, id: string) {
  return client.product.findFirst({
    where: { AND: [PUBLISHED, { id }] },
    select: {
      id: true,
      warrantyMonths: true,
      primaryCategoryId: true,
      translations: { select: { locale: true, title: true, slug: true, shortDescription: true } },
      variants: {
        where: { isActive: true, deletedAt: null, price: { gt: 0n } },
        orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { sku: "asc" }],
        select: {
          id: true,
          sku: true,
          isDefault: true,
          price: true,
          compareAtPrice: true,
          minOrderQty: true,
          maxOrderQty: true,
          weightGrams: true,
          colorHex: true,
          translations: { select: { locale: true, modelName: true, colorName: true } },
        },
      },
      images: {
        where: {
          media: { kind: { in: ["image", "video"] }, visibility: "public", status: "ready", deletedAt: null },
          OR: [{ variantId: null }, { variant: { isActive: true, deletedAt: null } }],
        },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        select: { id: true, alt: true, variantId: true, media: { select: { ...mediaSelect.select, storageKey: true, mimeType: true } } },
      },
      identifiers: {
        where: { type: { in: ["oem", "manufacturer_pn", "alternative_pn", "superseded_pn"] }, OR: [{ variantId: null }, { variant: { isActive: true, deletedAt: null } }] },
        orderBy: [{ isPrimary: "desc" }, { type: "asc" }, { value: "asc" }],
        select: { type: true, value: true },
      },
    },
  });
}

/** Products whose title, SKU or part number matches (search and identifier forms already normalized). */
export function searchWhere(text: string, identifier: string): Prisma.ProductWhereInput {
  const or: Prisma.ProductWhereInput[] = [];
  if (text) or.push({ translations: { some: { searchTitle: { contains: text, mode: "insensitive" } } } });
  if (identifier) {
    or.push({ identifiers: { some: { normalizedValue: { startsWith: identifier }, OR: [{ variantId: null }, { variant: { isActive: true, deletedAt: null } }] } } });
    or.push({ variants: { some: { isActive: true, deletedAt: null, skuNormalized: { startsWith: identifier } } } });
  }
  return or.length ? { OR: or } : { id: { in: [] } };
}

// Cart ---------------------------------------------------------------------------

/** Variants a visitor can buy now: active, priced, of a published product. */
export async function purchasableVariants(client: DbClient, ids: readonly string[]) {
  return client.productVariant.findMany({
    where: { id: { in: [...ids] }, isActive: true, deletedAt: null, price: { gt: 0n }, product: PUBLISHED },
    select: {
      id: true,
      sku: true,
      price: true,
      compareAtPrice: true,
      minOrderQty: true,
      maxOrderQty: true,
      weightGrams: true,
      product: {
        select: {
          id: true,
          translations: { select: { locale: true, title: true, slug: true } },
          images: {
            where: { media: publicImage.where, OR: [{ variantId: null }, { variant: { isActive: true, deletedAt: null } }] },
            orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
            take: 1,
            select: { alt: true, media: mediaSelect },
          },
        },
      },
    },
  });
}

/**
 * Inside an order's transaction: the current price and limits of variants
 * that can still be bought, with the variant and product rows share-locked
 * so a price change or unpublish waits until the order is committed.
 */
export async function lockPurchasableVariants(tx: Prisma.TransactionClient, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return tx.$queryRaw<{ id: string; price: bigint; min_order_qty: number; max_order_qty: number | null }[]>`
    SELECT v.id, v.price, v.min_order_qty, v.max_order_qty
      FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE v.id = ANY(${[...ids]}::uuid[]) AND v.is_active AND v.deleted_at IS NULL AND v.price > 0
       AND p.status = 'active' AND p.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM product_variants d WHERE d.product_id = p.id AND d.is_default AND d.is_active AND d.deleted_at IS NULL AND d.price > 0)
     ORDER BY v.id
       FOR SHARE OF v, p`;
}

// Search index feed --------------------------------------------------------------

/** Published products as the search index needs them: titles, SKUs and part numbers. */
export async function productsForSearch(client: DbClient, where: Prisma.ProductWhereInput, take: number) {
  return client.product.findMany({
    where: { AND: [PUBLISHED, where] },
    orderBy: { id: "asc" },
    take,
    select: {
      id: true,
      publishedAt: true,
      translations: { select: { locale: true, title: true, searchTitle: true } },
          variants: { where: { isActive: true, deletedAt: null }, select: { sku: true, skuNormalized: true } },
      identifiers: {
        where: { OR: [{ variantId: null }, { variant: { isActive: true, deletedAt: null } }] },
        select: { value: true, normalizedValue: true },
      },
    },
  });
}

/** Cards for these products in the given order, skipping any that are no longer published. */
export async function productCardsByIdList(client: DbClient, ids: readonly string[]) {
  const rows = await client.product.findMany({ where: { AND: [PUBLISHED, { id: { in: [...ids] } }] }, select: productCardSelect });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// Sitemap ------------------------------------------------------------------------

/** Addresses of published products, newest change first (bounded). */
export async function sitemapProducts(client: DbClient, take: number) {
  return client.product.findMany({
    where: PUBLISHED,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take,
    select: { updatedAt: true, translations: { select: { locale: true, slug: true } } },
  });
}

/** Addresses of categories the shop shows: the category and every parent active and not deleted (bounded). */
export async function sitemapCategories(client: DbClient, take: number) {
  const visible = await client.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE shown AS (
      SELECT id, 0 AS depth FROM categories WHERE parent_id IS NULL AND is_active AND deleted_at IS NULL
      UNION ALL
      SELECT c.id, shown.depth + 1 FROM categories c JOIN shown ON c.parent_id = shown.id
       WHERE c.is_active AND c.deleted_at IS NULL AND shown.depth < 32
    )
    SELECT id FROM shown LIMIT ${take}`;
  return client.category.findMany({
    where: { id: { in: visible.map((v) => v.id) } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { updatedAt: true, translations: { select: { locale: true, slug: true } } },
  });
}
