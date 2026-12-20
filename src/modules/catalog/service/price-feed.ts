import "server-only";
import { db } from "@/lib/db";
import { normalizeIdentifier } from "@/lib/persian-text";
import { descriptionToPlainText } from "@/lib/rich-text";
import { pickRendition } from "@/modules/media/domain/image-rules";
import { feedVariantCount, feedVariantIds, feedVariantIdsBySku, feedVariantIdsBySlug, feedVariantsByIds, type FeedOrder, type FeedVariantRow } from "../repo/price-feed-repo";
import { servableRenditions } from "../repo/storefront-repo";

/**
 * The catalog as price-comparison sites (Torob) read it: one entry per
 * version (variant) on sale, with its own code (SKU) exactly as the owner
 * entered it. Public data only (what any visitor sees), so no actor; stock
 * comes from the inventory module and is added by the caller.
 */

export interface FeedItem {
  variantId: string;
  productId: string;
  /** The version's code (SKU) exactly as stored: the shop's accounting code. Never rewritten. */
  sku: string;
  title: { fa: string; en: string | null };
  /** Persian model and colour of the version (either may be null). */
  modelName: string | null;
  colorName: string | null;
  /** Persian address of the product page (slug). */
  slug: string;
  price: bigint;
  /** Price before the discount, only when higher than the price. */
  compareAtPrice: bigint | null;
  category: string | null;
  brand: string | null;
  warrantyMonths: number | null;
  /** The description as one line of plain text (no marks), or null. */
  shortDescription: string | null;
  /** Storage keys of the largest renditions (the version's own photos first), at most 10. */
  imageKeys: string[];
  /** OEM / manufacturer part numbers of the product. */
  partNumbers: string[];
  addedAt: Date;
  updatedAt: Date;
}

/** Images wanted: big enough for Torob (at least 900 px), never thumbnails. */
const IMAGE_WIDTH = 1200;
const MAX_IMAGES = 10;

function fa<T extends { locale: string }>(rows: readonly T[]): T | undefined {
  return rows.find((r) => r.locale === "fa") ?? rows[0];
}

function toItem(row: FeedVariantRow): FeedItem | null {
  const text = fa(row.product.translations);
  if (!text) return null;
  const en = row.product.translations.find((t) => t.locale === "en");
  const names = fa(row.translations);
  const keys = [...row.images, ...row.product.images]
    .map((i) => pickRendition(servableRenditions(i.media), IMAGE_WIDTH)?.key)
    .filter((k): k is string => Boolean(k));
  const description = descriptionToPlainText(text.shortDescription, { oneLine: true }).trim();
  const updated = row.product.updatedAt > row.updatedAt ? row.product.updatedAt : row.updatedAt;
  return {
    variantId: row.id,
    productId: row.product.id,
    sku: row.sku,
    title: { fa: text.title, en: en?.title ?? null },
    modelName: names?.modelName ?? null,
    colorName: names?.colorName ?? null,
    slug: text.slug,
    price: row.price,
    compareAtPrice: row.compareAtPrice && row.compareAtPrice > row.price ? row.compareAtPrice : null,
    category: row.product.primaryCategory ? (fa(row.product.primaryCategory.translations)?.name ?? null) : null,
    brand: row.product.brand ? (fa(row.product.brand.translations)?.name ?? null) : null,
    warrantyMonths: row.product.warrantyMonths,
    shortDescription: description || null,
    imageKeys: [...new Set(keys)].slice(0, MAX_IMAGES),
    partNumbers: row.product.identifiers.map((i) => i.value),
    addedAt: row.createdAt,
    updatedAt: updated,
  };
}

async function itemsInOrder(ids: readonly string[]): Promise<FeedItem[]> {
  const rows = await feedVariantsByIds(db(), ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    const item = row ? toItem(row) : null;
    return item ? [item] : [];
  });
}

/** How many versions are on sale. */
export function priceFeedCount(): Promise<number> {
  return feedVariantCount(db());
}

/**
 * A page of versions on sale, newest first by the given order. `lastId` is the
 * id of the last version read (for cursor paging), and `read` how many were
 * read, even if one was left out for lack of a Persian title.
 */
export async function priceFeedPage(query: { order: FeedOrder; skip: number; take: number; before?: string | null }): Promise<{ items: FeedItem[]; read: number; lastId: string | null }> {
  const ids = await feedVariantIds(db(), query);
  return { items: await itemsInOrder(ids), read: ids.length, lastId: ids.at(-1) ?? null };
}

/** Versions on sale with these codes, matched as the shop matches codes (normalized, so case and dashes don't matter). */
export async function priceFeedBySkus(skus: readonly string[]): Promise<FeedItem[]> {
  const normalized = [...new Set(skus.map((s) => normalizeIdentifier(s)).filter(Boolean))];
  return itemsInOrder(await feedVariantIdsBySku(db(), normalized));
}

/** Versions on sale of the products at these addresses (slugs). */
export async function priceFeedBySlugs(slugs: readonly string[]): Promise<FeedItem[]> {
  return itemsInOrder(await feedVariantIdsBySlug(db(), [...new Set(slugs)]));
}

export type { FeedOrder };
