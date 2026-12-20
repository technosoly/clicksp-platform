/**
 * Read-only queries for price-comparison feeds (Torob). One row per version
 * (variant) a visitor can buy now: active, priced, of a published product.
 * Only public fields: never cost prices, internal notes or who changed what.
 * Stock is read by the inventory module, not here.
 */
import { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/db";

/** The newest first by when the version was added, by its last change, or by id (for cursor paging). */
export type FeedOrder = "added" | "updated" | "id";

/** Versions on sale, as SQL over product_variants v joined to products p (same rule as the storefront's PUBLISHED). */
const ON_SALE = Prisma.sql`
  v.is_active AND v.deleted_at IS NULL AND v.price > 0
  AND p.status = 'active' AND p.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM product_variants d
               WHERE d.product_id = p.id AND d.is_default AND d.is_active AND d.deleted_at IS NULL AND d.price > 0)`;

const ORDER: Record<FeedOrder, Prisma.Sql> = {
  added: Prisma.sql`v.created_at DESC, v.id DESC`,
  updated: Prisma.sql`GREATEST(v.updated_at, p.updated_at) DESC, v.id DESC`,
  id: Prisma.sql`v.id DESC`,
};

/** How many versions are on sale. */
export async function feedVariantCount(client: DbClient): Promise<number> {
  const rows = await client.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM product_variants v JOIN products p ON p.id = v.product_id WHERE ${ON_SALE}`;
  return rows[0]?.n ?? 0;
}

/** Ids of versions on sale in the given order; `before` (an id) continues an id-ordered list. */
export async function feedVariantIds(client: DbClient, query: { order: FeedOrder; skip: number; take: number; before?: string | null }): Promise<string[]> {
  const before = query.before ? Prisma.sql`AND v.id < ${query.before}::uuid` : Prisma.empty;
  const rows = await client.$queryRaw<{ id: string }[]>`
    SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE ${ON_SALE} ${before}
     ORDER BY ${ORDER[query.order]}
     OFFSET ${query.skip} LIMIT ${query.take}`;
  return rows.map((r) => r.id);
}

/** Ids of versions on sale whose code (normalized) is one of these. */
export async function feedVariantIdsBySku(client: DbClient, skusNormalized: readonly string[]): Promise<string[]> {
  if (skusNormalized.length === 0) return [];
  const rows = await client.$queryRaw<{ id: string }[]>`
    SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE ${ON_SALE} AND v.sku_normalized = ANY(${[...skusNormalized]}::text[])
     ORDER BY v.created_at DESC, v.id DESC`;
  return rows.map((r) => r.id);
}

/** Ids of versions on sale of the products with these addresses (slugs, either language). */
export async function feedVariantIdsBySlug(client: DbClient, slugs: readonly string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const rows = await client.$queryRaw<{ id: string }[]>`
    SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE ${ON_SALE}
       AND EXISTS (SELECT 1 FROM product_translations t WHERE t.product_id = p.id AND t.slug = ANY(${[...slugs]}::text[]))
     ORDER BY v.created_at DESC, v.id DESC`;
  return rows.map((r) => r.id);
}

const publicImage = { kind: "image", visibility: "public", status: "ready", deletedAt: null } as const;

/** What a feed entry shows for these versions (any order; the caller orders). */
export async function feedVariantsByIds(client: DbClient, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return client.productVariant.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      sku: true,
      price: true,
      compareAtPrice: true,
      createdAt: true,
      updatedAt: true,
      translations: { select: { locale: true, modelName: true, colorName: true } },
      images: {
        where: { media: publicImage },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        select: { media: { select: { renditions: true, kind: true, visibility: true, status: true, deletedAt: true } } },
      },
      product: {
        select: {
          id: true,
          warrantyMonths: true,
          updatedAt: true,
          translations: { select: { locale: true, title: true, slug: true, shortDescription: true } },
          primaryCategory: { select: { translations: { select: { locale: true, name: true } } } },
          brand: { select: { translations: { select: { locale: true, name: true } } } },
          images: {
            where: { variantId: null, media: publicImage },
            orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
            select: { media: { select: { renditions: true, kind: true, visibility: true, status: true, deletedAt: true } } },
          },
          identifiers: {
            where: { variantId: null, type: { in: ["oem", "manufacturer_pn"] } },
            orderBy: [{ isPrimary: "desc" }, { type: "asc" }, { value: "asc" }],
            take: 3,
            select: { type: true, value: true },
          },
        },
      },
    },
  });
}

export type FeedVariantRow = Awaited<ReturnType<typeof feedVariantsByIds>>[number];
