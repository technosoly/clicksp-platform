/**
 * What the page appearance editor can change: the pages, the elements on
 * each page (with the CSS selector that finds them, written here in code and
 * never taken from a document), and the translation messages whose wording
 * each page shows. Pure data, shared by the server and the editor.
 *
 * Elements are found by `data-look="<page>.<element>"` attributes put on the
 * components for this purpose, or by their existing `data-testid`.
 */

export const DEVICES = ["desktop", "tablet", "mobile"] as const;
export type Device = (typeof DEVICES)[number];
/** The width each device previews at, in CSS pixels. */
export const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, tablet: 820, mobile: 390 };

/** Theme colours (CSS variables defined in app/globals.css). */
export const TOKENS = [
  "brand-orange",
  "brand-orange-strong",
  "brand-charcoal",
  "brand-silver",
  "brand-offwhite",
  "background",
  "foreground",
  "card",
  "muted",
  "muted-foreground",
  "border",
  "primary",
  "primary-foreground",
] as const;
export type Token = (typeof TOKENS)[number];
/** The values globals.css starts with, shown in the editor as the built-in colour. */
export const TOKEN_DEFAULTS: Record<Token, string> = {
  "brand-orange": "#c65a19",
  "brand-orange-strong": "#b85317",
  "brand-charcoal": "#17191c",
  "brand-silver": "#e5e3de",
  "brand-offwhite": "#f7f6f2",
  background: "#f7f6f2",
  foreground: "#17191c",
  card: "#ffffff",
  muted: "#efede8",
  "muted-foreground": "#5a5e63",
  border: "#dcd9d2",
  primary: "#b85317",
  "primary-foreground": "#ffffff",
};

/** Font choices (bundled or installed on the device: nothing is loaded from elsewhere). */
/** Each starts with the bundled emoji font (app/globals.css), which only covers emojis. */
export const FONTS = {
  vazirmatn: "'Clicksp Emoji', 'Vazirmatn Variable', Tahoma, 'Segoe UI', system-ui, sans-serif",
  system: "'Clicksp Emoji', system-ui, -apple-system, 'Segoe UI', Roboto, Tahoma, sans-serif",
  tahoma: "'Clicksp Emoji', Tahoma, Arial, sans-serif",
  serif: "'Clicksp Emoji', Georgia, 'Times New Roman', serif",
  mono: "'Clicksp Emoji', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
} as const;
export type FontKey = keyof typeof FONTS;
export const FONT_KEYS = Object.keys(FONTS) as [FontKey, ...FontKey[]];

export interface LookElement {
  key: string;
  selector: string;
  /** Its position among its siblings can change (CSS order in a column). */
  movable?: boolean;
}

export type PageGroup = "layout" | "store" | "info" | "auth";
/** Extra forms a page's editor shows besides style and wording. */
export type ContentPanel = "site" | "announcement" | "footer" | "contact" | "about" | "infoPages";

export interface LookPageDef {
  key: string;
  group: PageGroup;
  /** Store path the preview opens ("{product}" / "{category}" are filled with a real one), or null for parts of every page. */
  path: string;
  /** "store": inside the store layout (header, top bar, footer); "plain": on its own (admin sign-in, not found). */
  layout: "store" | "plain";
  elements: readonly LookElement[];
  /** Message keys (or key prefixes) whose wording this page's editor offers. */
  texts: readonly string[];
  content?: readonly ContentPanel[];
}

const look = (page: string, key: string, movable = false): LookElement => ({ key, selector: `[data-look="${page}.${key}"]`, ...(movable ? { movable } : {}) });
const tid = (key: string, testId: string, inner = ""): LookElement => ({ key, selector: `[data-testid="${testId}"]${inner}` });
const css = (key: string, selector: string): LookElement => ({ key, selector });

export const LOOK_PAGES = [
  {
    key: "site",
    group: "layout",
    path: "/",
    layout: "store",
    elements: [css("body", "body"), css("main", "#main"), css("headings", "#main h1, #main h2"), css("links", "#main a:not([class])"), tid("productCard", "product-card"), tid("productCardTitle", "product-card-title"), tid("productCardPrice", "product-card-price"), css("addButtons", '[data-testid="card-add-submit"], [data-testid="add-to-cart-submit"]')],
    texts: ["Metadata", "Common"],
    content: ["site"],
  },
  {
    key: "header",
    group: "layout",
    path: "/",
    layout: "store",
    elements: [look("header", "bar"), tid("announcement", "announcement-bar"), tid("mobileHeader", "mobile-header"), look("header", "mobileLogo"), tid("mobileMenu", "mobile-menu"), tid("mobileTabBar", "mobile-tab-bar"), tid("cartCount", "header-cart-count")],
    texts: ["Header.menu", "Header.openMenu", "Header.closeMenu", "Header.categories", "Header.categoriesShort", "Header.categoriesEmpty", "Header.allProducts", "Header.allIn", "Header.home", "Header.language", "Header.more"],
    content: ["announcement"],
  },
  {
    key: "topbar",
    group: "layout",
    path: "/",
    layout: "store",
    elements: [
      look("topbar", "row"),
      look("topbar", "logo"),
      tid("siteName", "header-site-name"),
      tid("search", "header-search"),
      tid("searchInput", "header-search", " input"),
      tid("searchButton", "header-search", " button"),
      look("topbar", "options"),
      tid("shop", "header-shop"),
      tid("about", "header-about"),
      tid("contact", "header-contact"),
      tid("cart", "header-cart"),
      tid("account", "header-account"),
      look("topbar", "language"),
    ],
    texts: ["Header.shop", "Header.about", "Header.contact", "Header.cart", "Header.account", "Header.myPanel", "Header.logout", "Header.search", "Header.searchPlaceholder", "Shop.searchLabel"],
  },
  {
    key: "footer",
    group: "layout",
    path: "/",
    layout: "store",
    elements: [look("footer", "bar"), look("footer", "inner"), look("footer", "brand"), look("footer", "logo"), tid("siteName", "footer-site-name"), tid("quick", "footer-quick"), css("quickLinks", '[data-testid="footer-quick"] a'), tid("reach", "footer-reach"), css("socialLinks", '[data-testid="footer-social"] a'), tid("trust", "footer-trust"), look("footer", "trustBox"), tid("note", "footer-note"), tid("pages", "footer-pages"), css("pageLinks", '[data-testid="footer-pages"] a'), look("footer", "rights")],
    texts: ["Footer"],
    content: ["footer"],
  },
  {
    key: "home",
    group: "store",
    path: "/",
    layout: "store",
    elements: [look("home", "page"), look("home", "hero", true), look("home", "slider", true), look("home", "categories", true), look("home", "categoriesHeading"), css("categoryBoxes", '[data-testid="home-categories"] > li'), look("home", "latest", true), look("home", "latestHeading")],
    texts: ["Home", "Shop.categories", "Shop.categoriesEmpty", "Shop.latest", "Shop.productsEmpty", "Header.viewProducts"],
  },
  {
    key: "shop",
    group: "store",
    path: "/shop",
    layout: "store",
    elements: [look("shop", "page"), tid("heading", "shop-heading"), tid("count", "shop-count"), tid("filters", "shop-filter-sidebar"), tid("sort", "shop-sort"), tid("results", "shop-results")],
    texts: ["Header.shopTitle", "Header.shopEmpty", "Header.shopCount", "Shop.filters", "Shop.productsEmpty", "Shop.pagination", "Shop.previous", "Shop.next", "Shop.pageOf"],
  },
  {
    key: "category",
    group: "store",
    path: "/c/{category}",
    layout: "store",
    elements: [look("category", "page"), tid("heading", "category-heading"), tid("filters", "shop-filter-sidebar"), tid("results", "shop-results")],
    texts: ["Shop.categoryEmpty", "Shop.productCount", "Shop.breadcrumbs", "Shop.home"],
  },
  {
    key: "search",
    group: "store",
    path: "/search?q=a",
    layout: "store",
    elements: [look("search", "page"), tid("summary", "search-summary"), tid("results", "shop-results")],
    texts: ["Shop.searchTitle", "Shop.searchHint", "Shop.searchResults", "Shop.searchEmpty", "Shop.search"],
  },
  {
    key: "product",
    group: "store",
    path: "/p/{product}",
    layout: "store",
    elements: [
      look("product", "page"),
      tid("gallery", "product-gallery"),
      tid("photo", "product-photo"),
      tid("thumbs", "gallery-thumb"),
      tid("title", "product-title"),
      tid("price", "product-price"),
      tid("options", "product-options"),
      tid("availability", "product-availability"),
      tid("description", "product-description"),
      tid("addToCart", "add-to-cart-submit"),
      tid("buyBar", "product-buy-bar"),
      look("product", "details"),
    ],
    texts: ["Shop.availability", "Shop.sku", "Shop.warranty", "Shop.warrantyMonths", "Shop.genuine", "Shop.identifierTypes", "Shop.otherVersions", "Shop.color", "Shop.model", "Shop.chooseOptions", "Shop.description", "Shop.gallery", "Shop.lightbox", "Shop.zoom", "Shop.moreOptions", "Cart.add", "Cart.adding", "Cart.added", "Cart.quantity", "Cart.viewCart"],
  },
  {
    key: "cart",
    group: "store",
    path: "/cart",
    layout: "store",
    elements: [look("cart", "page"), look("cart", "heading"), tid("empty", "cart-empty"), tid("lines", "cart-lines"), tid("line", "cart-line"), tid("lineTitle", "cart-line-title"), tid("summary", "cart-summary"), tid("checkout", "cart-checkout")],
    texts: ["Cart.title", "Cart.empty", "Cart.continue", "Cart.subtotal", "Cart.shippingLater", "Cart.checkout", "Cart.remove", "Cart.drawerTitle", "Cart.drawerViewCart", "Cart.drawerCheckout"],
  },
  {
    key: "checkout",
    group: "store",
    path: "/checkout",
    layout: "store",
    elements: [look("checkout", "page"), tid("heading", "checkout-heading"), tid("form", "checkout-form"), tid("summary", "checkout-summary")],
    texts: ["Checkout", "Delivery"],
  },
  {
    key: "about",
    group: "info",
    path: "/about",
    layout: "store",
    elements: [look("about", "page"), look("about", "hero"), look("about", "statement"), tid("values", "about-values")],
    texts: ["About"],
  },
  {
    key: "contact",
    group: "info",
    path: "/contact",
    layout: "store",
    elements: [look("contact", "page"), tid("heading", "contact-heading"), tid("map", "contact-map"), tid("extra", "contact-extra")],
    texts: ["Contact"],
    content: ["contact"],
  },
  {
    key: "infoPage",
    group: "info",
    path: "/pages/terms",
    layout: "store",
    elements: [look("infoPage", "page"), tid("title", "info-page-title"), tid("body", "info-page")],
    texts: [],
    content: ["infoPages"],
  },
  {
    key: "customerLogin",
    group: "auth",
    path: "/login",
    layout: "store",
    elements: [look("customerLogin", "page"), look("customerLogin", "card"), tid("heading", "customer-login-heading"), look("customerLogin", "subtitle"), tid("phoneBoxes", "phone-boxes"), tid("submit", "otp-request-submit")],
    texts: ["CustomerAuth", "OtpInput"],
  },
  {
    key: "adminLogin",
    group: "auth",
    path: "/admin/login",
    layout: "plain",
    elements: [look("adminLogin", "page"), look("adminLogin", "brand"), look("adminLogin", "logo"), look("adminLogin", "card"), tid("heading", "admin-login-heading"), look("adminLogin", "subtitle"), tid("submit", "admin-login-submit"), tid("forgot", "admin-forgot-password")],
    texts: ["AdminAuth.loginTitle", "AdminAuth.loginSubtitle", "AdminAuth.identifier", "AdminAuth.password", "AdminAuth.signIn", "AdminAuth.signingIn", "AdminAuth.forgotLink", "AdminAuth.mfaTitle", "AdminAuth.mfaSubtitle", "AdminAuth.mfaCode", "AdminAuth.verify", "Admin.title"],
  },
  {
    key: "notFound",
    group: "store",
    path: "/look-preview-missing-page",
    layout: "plain",
    elements: [look("notFound", "page"), look("notFound", "title"), look("notFound", "description"), look("notFound", "button")],
    texts: ["NotFound"],
  },
] as const satisfies readonly LookPageDef[];

export type PageKey = (typeof LOOK_PAGES)[number]["key"];
export const PAGE_KEYS = LOOK_PAGES.map((p) => p.key) as readonly PageKey[];
export const isPageKey = (key: string): key is PageKey => (PAGE_KEYS as readonly string[]).includes(key);
export const pageDef = (key: PageKey): LookPageDef => LOOK_PAGES.find((p) => p.key === key)!;

export function elementOf(page: PageKey, key: string): LookElement | undefined {
  return (pageDef(page).elements as readonly LookElement[]).find((e) => e.key === key);
}

/** True when a message key is one of the page's editable keys (an exact key or under a listed prefix). */
export function pageOffersText(page: PageKey, key: string): boolean {
  return pageDef(page).texts.some((prefix) => key === prefix || key.startsWith(`${prefix}.`));
}

/** Every message key any page offers (the only keys a document may reword). */
export function isEditableTextKey(key: string): boolean {
  return PAGE_KEYS.some((p) => pageOffersText(p, key));
}
