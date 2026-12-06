import type { PageKey as LookPageKey } from "@/modules/appearance/domain/registry";
import { emptyDocument, type BuilderDocument, type Node } from "./document";

/**
 * The store's own pages in the page builder. Each one starts as its
 * built-in parts (natives: the header, the cart, the product details...),
 * so it shows exactly as before until the Super Admin adds, moves or styles
 * something. The header and footer are shared by every store page.
 */

export const SYSTEM_PAGE_KEYS = ["header", "footer", "home", "shop", "category", "search", "product", "cart", "checkout", "about", "contact", "infoPage", "customerLogin"] as const;
export type SystemPageKey = (typeof SYSTEM_PAGE_KEYS)[number];
export const isSystemPageKey = (k: string): k is SystemPageKey => (SYSTEM_PAGE_KEYS as readonly string[]).includes(k);

export interface SystemPageDef {
  key: SystemPageKey;
  /** The header and footer are parts of every page; the rest are pages. */
  region: boolean;
  /** Path the editor previews ("{product}" / "{category}" are filled with a real one). */
  path: string;
  natives: readonly string[];
  /** The page appearance (look) keys whose built-in parts these natives show, for their inner styles and wording. */
  look: readonly LookPageKey[];
  /** Pages about one product: store elements without a chosen product show this one. */
  productContext?: boolean;
}

export const SYSTEM_PAGES: readonly SystemPageDef[] = [
  { key: "header", region: true, path: "/", natives: ["announcement", "header"], look: ["header", "topbar"] },
  { key: "footer", region: true, path: "/", natives: ["footer"], look: ["footer"] },
  { key: "home", region: false, path: "/", natives: ["home.scrollHero", "home.slider", "home.categories", "home.latest"], look: ["home"] },
  { key: "shop", region: false, path: "/shop", natives: ["shop.main"], look: ["shop"] },
  { key: "category", region: false, path: "/c/{category}", natives: ["category.main"], look: ["category"] },
  { key: "search", region: false, path: "/search?q=a", natives: ["search.main"], look: ["search"] },
  { key: "product", region: false, path: "/p/{product}", natives: ["product.main"], look: ["product"], productContext: true },
  { key: "cart", region: false, path: "/cart", natives: ["cart.main"], look: ["cart"] },
  { key: "checkout", region: false, path: "/checkout", natives: ["checkout.main"], look: ["checkout"] },
  { key: "about", region: false, path: "/about", natives: ["about.main"], look: ["about"] },
  { key: "contact", region: false, path: "/contact", natives: ["contact.main"], look: ["contact"] },
  { key: "infoPage", region: false, path: "/pages/terms", natives: ["infoPage.main"], look: ["infoPage"] },
  { key: "customerLogin", region: false, path: "/login", natives: ["customerLogin.main"], look: ["customerLogin"] },
];

export const systemPage = (key: SystemPageKey): SystemPageDef => SYSTEM_PAGES.find((p) => p.key === key)!;

export const nativeId = (key: string, index: number) => `nat${index}${key.toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 16);

export const nativeNode = (key: string, index: number): Node => ({ id: nativeId(key, index), type: "native", props: { key } });

/** The document a store page starts with: its built-in parts, in their usual order. */
export function defaultDocument(key: SystemPageKey): BuilderDocument {
  return emptyDocument(systemPage(key).natives.map((n, i) => nativeNode(n, i)));
}

// Custom pages -----------------------------------------------------------------------------------

/** First path segments the store already uses: a new page can't take them. */
export const RESERVED_SLUGS = new Set(["about", "account", "admin", "api", "c", "cart", "checkout", "contact", "login", "media", "p", "pages", "search", "shop", "hero", "brand", "fonts", "icons", "images", "fa", "en", "sitemap", "robots", "manifest", "favicon", "_next", "embed", "preview", "builder"]);

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 80;

export type SlugProblem = "slug_format" | "slug_reserved";
export function checkSlug(slug: string): SlugProblem | null {
  if (slug.length < 1 || slug.length > SLUG_MAX || !SLUG.test(slug)) return "slug_format";
  if (RESERVED_SLUGS.has(slug)) return "slug_reserved";
  return null;
}
