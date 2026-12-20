/**
 * One product entry of Torob's Product API v3 response
 * (https://github.com/torob/Torob-Sync/blob/main/product_api_v3.md, 2.4 and 6).
 * Pure: the service passes the catalog entry, whether it can be bought now,
 * the site address and the wording from the translation messages.
 *
 * - page_unique is the version's code (SKU) exactly as the owner entered it:
 *   the same code as the shop's accounting system. Never rewritten.
 * - product_group_id groups the versions (colours, models) of one product.
 * - current_price is whole Toman (rounded up from Rial by src/lib/money, so
 *   Torob never shows less than the site charges); 0 when it can't be bought,
 *   as the guide asks.
 * - text fields are cut to Torob's maximum lengths.
 */
import { toWholeToman } from "@/lib/money";
import type { FeedItem } from "@/modules/catalog/service/price-feed";
import { mediaUrl } from "@/modules/media/domain/image-rules";

export interface TorobProduct {
  page_unique: string;
  page_url: string;
  product_group_id: string;
  title: string;
  subtitle?: string;
  current_price: number;
  old_price?: number;
  availability: boolean;
  category_name?: string;
  image_links: string[];
  short_desc?: string;
  spec: Record<string, string>;
  guarantee?: string;
  date_added: string;
  date_updated: string;
}

export interface TorobLabels {
  sku: string;
  brand: string;
  partNumber: string;
  model: string;
  color: string;
  /** e.g. "{months} months warranty", already filled in. */
  warranty: (months: number) => string;
}

const cut = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text);

function toman(amount: bigint): number {
  const whole = toWholeToman(amount, "up");
  return whole > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(whole);
}

/** Absolute address of the Persian product page. */
export function productPageUrl(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/fa/p/${encodeURIComponent(slug)}`;
}

export function toTorobProduct(item: FeedItem, input: { available: boolean; baseUrl: string; labels: TorobLabels }): TorobProduct {
  const { available, labels } = input;
  const base = input.baseUrl.replace(/\/+$/, "");
  const versionName = [item.modelName, item.colorName].filter(Boolean).join(" ");
  const spec: Record<string, string> = { [labels.sku]: item.sku };
  if (item.brand) spec[labels.brand] = item.brand;
  if (item.partNumbers.length) spec[labels.partNumber] = item.partNumbers.join("، ");
  if (item.modelName) spec[labels.model] = item.modelName;
  if (item.colorName) spec[labels.color] = item.colorName;

  const product: TorobProduct = {
    page_unique: item.sku,
    page_url: cut(productPageUrl(base, item.slug), 1500),
    product_group_id: item.productId,
    title: cut(versionName ? `${item.title.fa} ${versionName}` : item.title.fa, 500),
    current_price: available ? toman(item.price) : 0,
    availability: available,
    image_links: item.imageKeys.map((k) => `${base}${mediaUrl(k)}`).filter((u) => u.length <= 1000),
    spec,
    date_added: item.addedAt.toISOString(),
    date_updated: item.updatedAt.toISOString(),
  };
  if (item.title.en) product.subtitle = cut(item.title.en, 500);
  if (available && item.compareAtPrice) product.old_price = toman(item.compareAtPrice);
  if (item.category) product.category_name = cut(item.category, 200);
  if (item.shortDescription) product.short_desc = cut(item.shortDescription, 500);
  if (item.warrantyMonths && item.warrantyMonths > 0) product.guarantee = cut(labels.warranty(item.warrantyMonths), 200);
  return product;
}
