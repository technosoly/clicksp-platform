import "server-only";
import { db } from "@/lib/db";
import { normalizeForSearch, normalizeForStorage, normalizeIdentifier, toEnDigits } from "@/lib/persian-text";
import { pickRendition, type Rendition } from "@/modules/media/domain/image-rules";
import {
  categoryBySlug,
  categoryChainActive,
  categoryCrumb,
  categoryForShop,
  categoryWithDescendants,
  filteredProductIds,
  publishedPriceRange,
  productCards,
  productCardsByIdList,
  productsForSearch,
  productForShop,
  productIdBySlug,
  lockPurchasableVariants,
  menuCategories,
  purchasableVariants,
  searchWhere,
  servableRenditions,
  sitemapCategories,
  shopSubcategories,
  sitemapProducts,
  topCategories,
  type ProductCardRow,
  type ShopSortKey,
} from "../repo/storefront-repo";

/**
 * The public catalog for the storefront. These reads need no actor: they
 * return only what any visitor may see (published products, active
 * categories, public images), never costs or internal fields.
 * Anything that changes data or shows a customer's own data takes an actor.
 */

export type ShopLocale = "fa" | "en";
export const PAGE_SIZE = 24;


/** The row for the locale, else the Persian one (always present for business content). */
export function pick<T extends { locale: string }>(rows: readonly T[], locale: ShopLocale): T | undefined {
  return rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === "fa") ?? rows[0];
}

function altText(alt: unknown, locale: ShopLocale, fallback: string): string {
  if (alt && typeof alt === "object") {
    const value = (alt as Record<string, unknown>)[locale] ?? (alt as Record<string, unknown>).fa;
    if (typeof value === "string" && value) return value;
  }
  return fallback;
}

/** One version (colour, model) a product card can switch to. */
export interface CardVariant {
  variantId: string;
  sku: string;
  color: string | null;
  colorHex: string | null;
  model: string | null;
  price: bigint;
  compareAtPrice: bigint | null;
  minOrderQty: number;
  maxOrderQty: number | null;
  /** The version's own photo, else one of another version in the same colour; null: the product's photo. */
  image: { renditions: Rendition[]; alt: string } | null;
}

export interface ProductCard {
  id: string;
  title: string;
  slug: string;
  sku: string;
  variantId: string;
  price: bigint;
  compareAtPrice: bigint | null;
  minOrderQty: number;
  maxOrderQty: number | null;
  /** The product has several versions (colour, model) to choose from. */
  hasOptions: boolean;
  /** How many versions are on sale. */
  variantCount: number;
  /** The versions the card can switch between, the main one first (only when there are several). */
  variants: CardVariant[];
  image: { renditions: Rendition[]; alt: string };
}

function toCard(row: ProductCardRow, locale: ShopLocale): ProductCard | null {
  const text = pick(row.translations, locale);
  const variant = row.variants.find((v) => v.isDefault) ?? row.variants[0];
  if (!text || !variant) return null;
  const image = row.images[0];
  const compareAt = (v: { price: bigint; compareAtPrice: bigint | null }) => (v.compareAtPrice && v.compareAtPrice > v.price ? v.compareAtPrice : null);

  let variants: CardVariant[] = [];
  if (row.variants.length > 1) {
    const named = row.variants.map((v) => {
      const own = v.translations.find((x) => x.locale === locale);
      const fa = v.translations.find((x) => x.locale === "fa");
      const photo = v.images[0];
      const renditions = photo ? servableRenditions(photo.media) : [];
      return {
        v,
        color: own?.colorName ?? fa?.colorName ?? null,
        model: own?.modelName ?? fa?.modelName ?? null,
        image: renditions.length ? { renditions, alt: altText(photo!.alt, locale, text.title) } : null,
      };
    });
    // A version without its own photo borrows one of the same colour.
    const byColor = new Map<string, CardVariant["image"]>();
    for (const n of named) if (n.image && n.color && !byColor.has(n.color)) byColor.set(n.color, n.image);
    variants = named.map(({ v, color, model, image: own }) => ({
      variantId: v.id,
      sku: v.sku,
      color,
      colorHex: v.colorHex,
      model,
      price: v.price,
      compareAtPrice: compareAt(v),
      minOrderQty: v.minOrderQty,
      maxOrderQty: v.maxOrderQty,
      image: own ?? (color ? (byColor.get(color) ?? null) : null),
    }));
    // Versions with neither colour nor model name can't be told apart on a card.
    if (variants.every((x) => !x.color && !x.model)) variants = [];
  }

  return {
    id: row.id,
    title: text.title,
    slug: text.slug,
    sku: variant.sku,
    variantId: variant.id,
    price: variant.price,
    compareAtPrice: compareAt(variant),
    minOrderQty: variant.minOrderQty,
    maxOrderQty: variant.maxOrderQty,
    hasOptions: row._count.variants > 1,
    variantCount: row._count.variants,
    variants,
    image: { renditions: image ? servableRenditions(image.media) : [], alt: image ? altText(image.alt, locale, text.title) : text.title },
  };
}

const cards = (rows: ProductCardRow[], locale: ShopLocale) => rows.map((r) => toCard(r, locale)).filter((c): c is ProductCard => c !== null);

/** Page numbers from the URL: 1..1000, anything else is page 1. */
export function pageNumber(input: string | string[] | undefined): number {
  const n = typeof input === "string" ? Number(toEnDigits(input)) : 1;
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
}

// Home -------------------------------------------------------------------------

/** Top categories and the newest products for the home page; a limit of 0 skips that query. */
export async function shopHome(locale: ShopLocale, limits: { categories: number; latest: number } = { categories: 24, latest: 8 }) {
  const categoryTake = Math.min(Math.max(0, Math.trunc(limits.categories)), 48);
  const latestTake = Math.min(Math.max(0, Math.trunc(limits.latest)), 48);
  const [categories, latest] = await Promise.all([
    categoryTake ? topCategories(db(), categoryTake) : [],
    latestTake ? productCards(db(), {}, 0, latestTake) : { rows: [] },
  ]);
  return {
    categories: categories.map((c) => {
      const text = pick(c.translations, locale);
      return { id: c.id, name: text?.name ?? "", slug: text?.slug ?? "", renditions: servableRenditions(c.image) };
    }),
    latest: cards(latest.rows, locale),
  };
}

/** Every published product, newest first, for the shop page. */
export async function shopAll(locale: ShopLocale, page: number) {
  const { rows, total } = await productCards(db(), {}, (page - 1) * PAGE_SIZE, PAGE_SIZE);
  return { products: cards(rows, locale), total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

// Shop filters -----------------------------------------------------------------

export interface FilterOption {
  id: string;
  name: string;
}

export interface ShopFacets {
  /** Active brand sub-categories with published products; [] until the owner adds some. */
  brands: FilterOption[];
  /** Active model sub-categories with published products; [] until the owner adds some. */
  models: FilterOption[];
  /** Cheapest and dearest main-version price in the shop; null when it is empty. */
  priceRange: { min: bigint; max: bigint } | null;
}

async function facetOptions(kind: "brand" | "model", locale: ShopLocale): Promise<FilterOption[]> {
  const rows = await shopSubcategories(db(), kind);
  return rows
    .flatMap((r) => {
      const name = (r.translations.find((t) => t.locale === locale) ?? r.translations.find((t) => t.locale === "fa"))?.name;
      return name ? [{ id: r.id, name }] : [];
    });
}

/** What the shop's filter panel offers. Brands and models come from the sub-categories (admin: ریز دسته‌بندی‌ها). */
export async function shopFacets(locale: ShopLocale): Promise<ShopFacets> {
  const [brands, models, priceRange] = await Promise.all([facetOptions("brand", locale), facetOptions("model", locale), publishedPriceRange(db())]);
  return { brands, models, priceRange };
}

/**
 * The shop page with filters and a sort order. Prices arrive in Rial (the
 * caller converts what was typed through src/lib/money); brand and model ids
 * not offered by `facets` are ignored. Several brands (or models) mean any of
 * them; a brand and a model together mean both.
 */
export async function shopFiltered(
  locale: ShopLocale,
  facets: ShopFacets,
  filter: { minPrice: bigint | null; maxPrice: bigint | null; brands: readonly string[]; models: readonly string[]; sort: ShopSortKey; page: number },
) {
  const groups: string[][] = [];
  for (const [chosen, offered] of [
    [filter.brands, facets.brands],
    [filter.models, facets.models],
  ] as const) {
    const valid = chosen.filter((id) => offered.some((o) => o.id === id));
    if (valid.length > 0) groups.push(valid);
  }
  const { ids, total } = await filteredProductIds(db(), {
    minPrice: filter.minPrice,
    maxPrice: filter.maxPrice,
    groups,
    sort: filter.sort,
    skip: (filter.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  const rows = ids.length ? await productCardsByIdList(db(), ids) : [];
  return { products: cards(rows, locale), total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  /** The category's own picture, used as its icon on phones; [] when none. */
  renditions: Rendition[];
  children: MenuSubcategory[];
}

export interface MenuSubcategory {
  id: string;
  name: string;
  slug: string;
  /** Its own active children (one more level), opened in place on phones. */
  children: { id: string; name: string; slug: string }[];
}

/** Root categories and their children for the phone categories sheet; [] when the owner has added none. */
export async function shopMenuCategories(locale: ShopLocale): Promise<MenuCategory[]> {
  const rows = await menuCategories(db());
  const named = (c: { id: string; translations: { locale: string; name: string; slug: string }[] }) => {
    const t = pick(c.translations, locale);
    return t?.name && t.slug ? { id: c.id, name: t.name, slug: t.slug } : null;
  };
  return rows.flatMap((c) => {
    const top = named(c);
    if (!top) return [];
    const children = c.children.flatMap((child) => {
      const sub = named(child);
      return sub ? [{ ...sub, children: child.children.map(named).filter((x): x is NonNullable<typeof x> => x !== null) }] : [];
    });
    return [{ ...top, renditions: servableRenditions(c.image), children }];
  });
}

// Categories -------------------------------------------------------------------

/** The category for a URL slug (any locale's slug works; the page links the locale's own). */
export async function categoryPage(locale: ShopLocale, slug: string, page: number, onlyProductIds: readonly string[] | null = null) {
  const matches = await categoryBySlug(db(), slug.slice(0, 160));
  const match = matches.find((m) => m.locale === locale) ?? matches[0];
  if (!match) return null;
  const category = await categoryForShop(db(), match.categoryId);
  // A category under a switched-off parent is hidden with it.
  if (!category || !(await categoryChainActive(db(), category.id))) return null;

  // Breadcrumbs up the tree (bounded; stops at an inactive parent).
  const crumbs: { name: string; slug: string }[] = [];
  let parentId = category.parentId;
  for (let i = 0; parentId && i < 10; i += 1) {
    const parent = await categoryCrumb(db(), parentId);
    if (!parent || !parent.isActive || parent.deletedAt) break;
    const text = pick(parent.translations, locale);
    crumbs.unshift({ name: text?.name ?? "", slug: text?.slug ?? "" });
    parentId = parent.parentId;
  }

  const ids = await categoryWithDescendants(db(), category.id);
  const where = {
    categories: { some: { categoryId: { in: ids } } },
    ...(onlyProductIds ? { id: { in: [...onlyProductIds] } } : {}),
  };
  const { rows, total } = await productCards(db(), where, (page - 1) * PAGE_SIZE, PAGE_SIZE);
  const text = pick(category.translations, locale);
  return {
    id: category.id,
    name: text?.name ?? "",
    slug: text?.slug ?? slug,
    alternates: Object.fromEntries(category.translations.map((t) => [t.locale, t.slug])) as Partial<Record<ShopLocale, string>>,
    crumbs,
    children: category.children.map((c) => {
      const t = pick(c.translations, locale);
      return { id: c.id, name: t?.name ?? "", slug: t?.slug ?? "", renditions: servableRenditions(c.image) };
    }),
    products: cards(rows, locale),
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

// Products ---------------------------------------------------------------------

export async function productPage(locale: ShopLocale, slug: string) {
  const matches = await productIdBySlug(db(), slug.slice(0, 260));
  const match = matches.find((m) => m.locale === locale) ?? matches[0];
  if (!match) return null;
  const product = await productForShop(db(), match.productId);
  if (!product) return null;
  const text = pick(product.translations, locale);
  if (!text) return null;

  let category: { name: string; slug: string } | null = null;
  if (product.primaryCategoryId) {
    const c = await categoryCrumb(db(), product.primaryCategoryId);
    if (c?.isActive && !c.deletedAt && (await categoryChainActive(db(), c.id))) {
      const t = pick(c.translations, locale);
      if (t) category = { name: t.name, slug: t.slug };
    }
  }
  return {
    id: product.id,
    title: text.title,
    slug: text.slug,
    shortDescription: text.shortDescription,
    alternates: Object.fromEntries(product.translations.map((t) => [t.locale, t.slug])) as Partial<Record<ShopLocale, string>>,
    warrantyMonths: product.warrantyMonths,
    category,
    variants: product.variants.map(({ translations, ...v }) => {
      const own = translations.find((x) => x.locale === locale);
      const fa = translations.find((x) => x.locale === "fa");
      return {
        ...v,
        compareAtPrice: v.compareAtPrice && v.compareAtPrice > v.price ? v.compareAtPrice : null,
        model: own?.modelName ?? fa?.modelName ?? null,
        color: own?.colorName ?? fa?.colorName ?? null,
      };
    }),
    images: product.images.map((i) => ({ id: i.id, renditions: servableRenditions(i.media), alt: altText(i.alt, locale, text.title) })).filter((i) => i.renditions.length > 0),
    /** Photos and videos in gallery order (the main photo first); a photo may belong to one version (colour, model). */
    media: product.images.flatMap((i): ({ id: string; kind: "image"; renditions: ReturnType<typeof servableRenditions>; alt: string; variantId: string | null } | { id: string; kind: "video"; src: string; type: string; alt: string; variantId: null })[] => {
      const alt = altText(i.alt, locale, text.title);
      if (i.media.kind === "video") return /^vid\//.test(i.media.storageKey) ? [{ id: i.id, kind: "video", src: `/media/${i.media.storageKey}`, type: i.media.mimeType, alt, variantId: null }] : [];
      const renditions = servableRenditions(i.media);
      return renditions.length ? [{ id: i.id, kind: "image", renditions, alt, variantId: i.variantId }] : [];
    }),
    identifiers: product.identifiers,
  };
}

/**
 * A published product as the store's own channels show it (Telegram, Bale):
 * its Persian title, description and slug, its product code (the main
 * version's SKU), every version on sale with its Persian name (model ·
 * colour) and price, and the storage keys of its photos in gallery order (the
 * main photo first, at most 10, about 1280 pixels wide). Null when the
 * product isn't in the shop (a draft, archived, deleted or not priced). A
 * public read, like the product page: no actor.
 */
export async function productForSharing(productId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) return null;
  const product = await productForShop(db(), productId);
  const text = product ? pick(product.translations, "fa") : undefined;
  const main = product?.variants[0];
  if (!product || !text || !main) return null;
  const photoKeys = product.images
    .filter((i) => i.media.kind === "image")
    .map((i) => servableRenditions(i.media))
    .filter((r) => r.length > 0)
    .map((r) => pickRendition(r, 1280)?.key)
    .filter((k): k is string => Boolean(k))
    .slice(0, 10);
  const variants = product.variants.map((v) => {
    const fa = v.translations.find((x) => x.locale === "fa");
    return {
      name: [fa?.modelName, fa?.colorName].filter(Boolean).join(" · "),
      sku: v.sku,
      price: v.price,
      compareAtPrice: v.compareAtPrice && v.compareAtPrice > v.price ? v.compareAtPrice : null,
    };
  });
  return {
    id: product.id,
    title: text.title,
    slug: text.slug,
    shortDescription: text.shortDescription,
    sku: main.sku,
    price: main.price,
    compareAtPrice: variants[0]!.compareAtPrice,
    variants,
    photoKeys,
    photoKey: photoKeys[0] ?? null,
  };
}

/** Product cards for a set of ids (e.g. the parts that fit a motorcycle), newest first. */
export async function productCardsByIds(locale: ShopLocale, ids: readonly string[], page: number) {
  const { rows, total } = await productCards(db(), { id: { in: [...ids] } }, (page - 1) * PAGE_SIZE, PAGE_SIZE);
  return { products: cards(rows, locale), total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}


// Search -----------------------------------------------------------------------

export async function searchShop(locale: ShopLocale, query: string, page: number) {
  const { raw, text, identifier } = searchQuery(query);
  if (raw.length < 2) return { query: raw, products: [], total: 0, pages: 1 };
  const { rows, total } = await productCards(db(), searchWhere(text, identifier.length >= 3 ? identifier : ""), (page - 1) * PAGE_SIZE, PAGE_SIZE);
  return { query: raw, products: cards(rows, locale), total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Product cards in the order a search engine ranked them; ids that aren't published are dropped. */
export async function productCardsInOrder(locale: ShopLocale, ids: readonly string[]) {
  const wanted = [...new Set(ids)].filter((id) => UUID.test(id)).slice(0, 100);
  if (wanted.length === 0) return [];
  return cards(await productCardsByIdList(db(), wanted), locale);
}

/**
 * What the search index holds for published products, for the search module
 * (public data only). `after` pages through all of them by id; `ids` asks for
 * particular ones, and an id that is missing from the result is not published.
 */
export async function searchFeed(query: { ids: readonly string[] } | { after: string | null; take: number }) {
  const rows =
    "ids" in query
      ? await productsForSearch(db(), { id: { in: [...query.ids].filter((id) => UUID.test(id)) } }, query.ids.length)
      : await productsForSearch(db(), query.after ? { id: { gt: query.after } } : {}, query.take);
  return rows.map((r) => {
    const t = (locale: "fa" | "en") => r.translations.find((x) => x.locale === locale);
    return {
      id: r.id,
      publishedAt: r.publishedAt,
      fa: { title: t("fa")?.title ?? null, searchTitle: t("fa")?.searchTitle ?? null, brand: null },
      en: { title: t("en")?.title ?? null, searchTitle: t("en")?.searchTitle ?? null, brand: null },
      // As written and as normalized, so "AB-12 3" and "AB123" both find it.
      skus: r.variants.flatMap((v) => [v.sku, v.skuNormalized]),
      identifiers: r.identifiers.flatMap((i) => [i.value, i.normalizedValue]),
    };
  });
}

/** The query as both search paths read it: digits to ASCII, normalized letters, at most 100 characters. */
export function searchQuery(query: string) {
  const raw = normalizeForStorage(toEnDigits(query.slice(0, 200))).slice(0, 100).trim();
  return { raw, text: normalizeForSearch(raw), identifier: normalizeIdentifier(raw) };
}

// Cart -------------------------------------------------------------------------

export interface ShopVariant {
  variantId: string;
  productId: string;
  sku: string;
  title: string;
  slug: string;
  price: bigint;
  compareAtPrice: bigint | null;
  minQty: number;
  maxQty: number | null;
  /** Shipping weight; null when not entered. */
  weightGrams: number | null;
  /** Persian and English titles, for order snapshots. */
  titles: { fa: string; en: string | null };
  image: { renditions: Rendition[]; alt: string };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The variants a visitor can buy now, with today's price; ids not in the map can't be bought. */
export async function shopVariants(locale: ShopLocale, ids: readonly string[]): Promise<Map<string, ShopVariant>> {
  const wanted = [...new Set(ids)].filter((id) => UUID.test(id)).slice(0, 200);
  if (wanted.length === 0) return new Map();
  const rows = await purchasableVariants(db(), wanted);
  const out = new Map<string, ShopVariant>();
  for (const row of rows) {
    const text = pick(row.product.translations, locale);
    if (!text) continue;
    const image = row.product.images[0];
    out.set(row.id, {
      variantId: row.id,
      productId: row.product.id,
      sku: row.sku,
      title: text.title,
      slug: text.slug,
      price: row.price,
      compareAtPrice: row.compareAtPrice && row.compareAtPrice > row.price ? row.compareAtPrice : null,
      minQty: Math.max(1, row.minOrderQty),
      maxQty: row.maxOrderQty,
      weightGrams: row.weightGrams,
      titles: { fa: pick(row.product.translations, "fa")?.title ?? text.title, en: row.product.translations.find((t) => t.locale === "en")?.title ?? null },
      image: { renditions: image ? servableRenditions(image.media) : [], alt: image ? altText(image.alt, locale, text.title) : text.title },
    });
  }
  return out;
}

/** Current prices and limits of still-purchasable variants, locked for the caller's order transaction. */
export async function lockVariantPrices(tx: Parameters<typeof lockPurchasableVariants>[0], ids: readonly string[]) {
  const rows = await lockPurchasableVariants(tx, ids);
  return new Map(rows.map((r) => [r.id, { price: r.price, minQty: Math.max(1, r.min_order_qty), maxQty: r.max_order_qty }]));
}

// Sitemap ----------------------------------------------------------------------

export type SitemapEntry = { path: string; locale: "fa" | "en"; updatedAt: Date | null };

/** Public addresses of products and categories, per language that has its own address. */
export async function catalogSitemap(limit: number): Promise<SitemapEntry[]> {
  const [products, categories] = await Promise.all([sitemapProducts(db(), limit), sitemapCategories(db(), limit)]);
  const entries = (prefix: string, rows: { updatedAt: Date; translations: { locale: string; slug: string }[] }[]) =>
    rows.flatMap((r) => r.translations.flatMap((t) => (t.slug && (t.locale === "fa" || t.locale === "en") ? [{ path: `${prefix}/${t.slug}`, locale: t.locale as "fa" | "en", updatedAt: r.updatedAt }] : [])));
  return [...entries("/c", categories), ...entries("/p", products)];
}

/** Product cards for store addresses (slugs, either language), in the given order; unknown or unpublished ones are dropped. */
export async function productCardsBySlugs(locale: ShopLocale, slugs: readonly string[]) {
  const ids: string[] = [];
  for (const slug of [...new Set(slugs)].slice(0, 48)) {
    const matches = await productIdBySlug(db(), slug.slice(0, 260));
    const match = matches.find((m) => m.locale === locale) ?? matches[0];
    if (match) ids.push(match.productId);
  }
  return productCardsInOrder(locale, ids);
}
