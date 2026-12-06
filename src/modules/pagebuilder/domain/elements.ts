import { z } from "zod";
import { HTML_LIMIT } from "./html";
import { ICON_KEYS, type IconKey } from "./icons";
import { Href, RichText } from "./rich-text";
import { Color, SitePath, type Responsive, type StyleProp } from "./style";

/**
 * The page builder's element registry: every element type, its settings
 * (Zod schema, checked on every save), its defaults, the form fields the
 * editor shows for it, and which style values apply to its inner part.
 * Adding an element: add it here, add a renderer in
 * src/components/builder/render/elements.tsx and its labels in the
 * messages (Builder.elements.<type>).
 *
 * Pure: shared by the server and the editor.
 */

// Shared value types ----------------------------------------------------------------------------

const loc = (max: number) => z.object({ fa: z.string().max(max), en: z.string().max(max) }).partial().strict();
export const LText = loc(500);
export const LLong = loc(5_000);
export const LRich = z.object({ fa: RichText, en: RichText }).partial().strict();
export type LText = z.infer<typeof LText>;
export type LRich = z.infer<typeof LRich>;
export const Link = z.object({ href: Href, newTab: z.boolean().optional(), nofollow: z.boolean().optional() }).strict();
export type Link = z.infer<typeof Link>;
export const Img = z.object({ src: SitePath, w: z.number().int().min(1).max(20_000).optional(), h: z.number().int().min(1).max(20_000).optional() }).strict();
export type Img = z.infer<typeof Img>;
/** Store addresses for products and categories: their slugs. */
const Slug = z.string().min(1).max(200).regex(/^[\p{L}\p{N}][\p{L}\p{N}\-_.]*$/u);
const Icon = z.enum(ICON_KEYS);
const Field3 = z.enum(["off", "optional", "required"]);
const Tag = z.enum(["div", "section", "article", "aside", "header", "footer", "nav", "main"]);

// Fields shown in the editor ----------------------------------------------------------------------

export type FieldKind =
  | "text"
  | "textarea"
  | "rich"
  | "number"
  | "select"
  | "toggle"
  | "image"
  | "link"
  | "icon"
  | "datetime"
  | "code"
  | "html"
  | "video"
  | "product"
  | "category"
  | "products"
  | "menu"
  | "color"
  | "list";

export interface FieldDef {
  key: string;
  kind: FieldKind;
  options?: readonly (string | number)[];
  min?: number;
  max?: number;
  /** For "list": the fields of each item and the item a new row starts with. */
  item?: readonly FieldDef[];
  newItem?: () => Record<string, unknown>;
  /** Shown only when another setting has one of these values. */
  when?: { key: string; is: readonly unknown[] };
}

export type ElementGroup = "basic" | "layout" | "advanced" | "commerce" | "native";

export interface ElementDef {
  type: string;
  group: ElementGroup;
  icon: IconKey | "heading" | "text" | "image" | "video" | "button" | "divider" | "spacer" | "code" | "container" | "section" | "columns" | "grid" | "flex" | "gallery" | "carousel" | "tabs" | "accordion" | "countdown" | "form" | "html" | "native" | "menu";
  /** Other elements can be put inside it. */
  container: boolean;
  props: z.ZodType<Record<string, unknown>>;
  defaults: () => Record<string, unknown>;
  style?: () => Responsive;
  fields: readonly FieldDef[];
  /** Style values applied to the element's inner part (the button, the picture...) instead of its outer box. */
  inner?: readonly StyleProp[];
  /** Holds code (custom HTML, scripts): changing it needs appearance.code. */
  code?: boolean;
  /** Shows store data (products, categories): rendered on the server. */
  data?: boolean;
  /** Only on the pages that offer it (the page's built-in parts). */
  hidden?: boolean;
}

const BOX_INNER: StyleProp[] = ["background", "gradient", "backgroundImage", "backgroundSize", "backgroundPosition", "backgroundRepeat", "borderWidth", "borderStyle", "borderColor", "radius", "shadow", "padding", "transition", "width", "minWidth", "maxWidth", "height", "minHeight", "color", "cursor"];
const BOX_LAYOUT: StyleProp[] = ["display", "flexDirection", "flexWrap", "justifyContent", "alignItems", "gap", "gridColumns", "gridRows"];
const MEDIA_INNER: StyleProp[] = ["width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight", "radius", "borderWidth", "borderStyle", "borderColor", "shadow", "opacity", "filter", "objectFit", "aspectRatio", "transition"];

const pad = (v: string) => [v, v, v, v] as [string, string, string, string];
const fields = {
  link: { key: "link", kind: "link" } as FieldDef,
  product: { key: "product", kind: "product" } as FieldDef,
};

const def = <P extends z.ZodRawShape>(d: Omit<ElementDef, "props"> & { props: P }): ElementDef => ({ ...d, props: z.object(d.props).strict() as unknown as z.ZodType<Record<string, unknown>> });

export const ELEMENTS: readonly ElementDef[] = [
  // Basic ----------------------------------------------------------------------------------------
  def({
    type: "heading",
    group: "basic",
    icon: "heading",
    container: false,
    props: { text: LText, tag: z.enum(["h1", "h2", "h3", "h4", "h5", "h6", "p", "div"]), link: Link.optional() },
    defaults: () => ({ text: { fa: "عنوان", en: "Heading" }, tag: "h2" }),
    style: () => ({ desktop: { fontSize: "32px", fontWeight: 700, lineHeight: 1.4 }, mobile: { fontSize: "24px" } }),
    fields: [{ key: "text", kind: "text" }, { key: "tag", kind: "select", options: ["h1", "h2", "h3", "h4", "h5", "h6", "p", "div"] }, fields.link],
  }),
  def({
    type: "text",
    group: "basic",
    icon: "text",
    container: false,
    props: { content: LRich },
    defaults: () => ({ content: { fa: [{ k: "p", c: [{ t: "متن خود را اینجا بنویسید." }] }], en: [{ k: "p", c: [{ t: "Write your text here." }] }] } }),
    style: () => ({ desktop: { lineHeight: 1.9 } }),
    fields: [{ key: "content", kind: "rich" }],
  }),
  def({
    type: "image",
    group: "basic",
    icon: "image",
    container: false,
    props: { image: Img.optional(), alt: LText, caption: LText, link: Link.optional(), lightbox: z.boolean() },
    defaults: () => ({ alt: {}, caption: {}, lightbox: false }),
    fields: [{ key: "image", kind: "image" }, { key: "alt", kind: "text" }, { key: "caption", kind: "text" }, fields.link, { key: "lightbox", kind: "toggle" }],
    inner: MEDIA_INNER,
  }),
  def({
    type: "video",
    group: "basic",
    icon: "video",
    container: false,
    props: { src: SitePath.optional(), poster: Img.optional(), autoplay: z.boolean(), loop: z.boolean(), muted: z.boolean(), controls: z.boolean() },
    defaults: () => ({ autoplay: false, loop: false, muted: false, controls: true }),
    fields: [{ key: "src", kind: "video" }, { key: "poster", kind: "image" }, { key: "autoplay", kind: "toggle" }, { key: "loop", kind: "toggle" }, { key: "muted", kind: "toggle" }, { key: "controls", kind: "toggle" }],
    inner: MEDIA_INNER,
  }),
  def({
    type: "button",
    group: "basic",
    icon: "button",
    container: false,
    props: {
      text: LText,
      link: Link.optional(),
      icon: Icon.optional(),
      iconPosition: z.enum(["start", "end"]),
      variant: z.enum(["primary", "secondary", "outline", "ghost"]),
      size: z.enum(["sm", "md", "lg"]),
    },
    defaults: () => ({ text: { fa: "دکمه", en: "Button" }, iconPosition: "start", variant: "primary", size: "md" }),
    fields: [
      { key: "text", kind: "text" },
      fields.link,
      { key: "variant", kind: "select", options: ["primary", "secondary", "outline", "ghost"] },
      { key: "size", kind: "select", options: ["sm", "md", "lg"] },
      { key: "icon", kind: "icon" },
      { key: "iconPosition", kind: "select", options: ["start", "end"] },
    ],
    inner: BOX_INNER,
  }),
  def({
    type: "icon",
    group: "basic",
    icon: "star",
    container: false,
    props: { icon: Icon, size: z.number().int().min(8).max(300), strokeWidth: z.number().min(0.5).max(4), label: LText, link: Link.optional() },
    defaults: () => ({ icon: "star", size: 40, strokeWidth: 1.8, label: {} }),
    style: () => ({ desktop: { color: "var(--brand-orange-strong)" } }),
    fields: [{ key: "icon", kind: "icon" }, { key: "size", kind: "number", min: 8, max: 300 }, { key: "strokeWidth", kind: "number", min: 0.5, max: 4 }, { key: "label", kind: "text" }, fields.link],
  }),
  def({
    type: "divider",
    group: "basic",
    icon: "divider",
    container: false,
    props: { lineStyle: z.enum(["solid", "dashed", "dotted", "double"]), thickness: z.number().int().min(1).max(20), color: Color.optional(), width: z.number().int().min(1).max(100) },
    defaults: () => ({ lineStyle: "solid", thickness: 1, width: 100 }),
    style: () => ({ desktop: { padding: ["16px", "0", "16px", "0"] } }),
    fields: [
      { key: "lineStyle", kind: "select", options: ["solid", "dashed", "dotted", "double"] },
      { key: "thickness", kind: "number", min: 1, max: 20 },
      { key: "width", kind: "number", min: 1, max: 100 },
      { key: "color", kind: "color" },
    ],
  }),
  def({
    type: "spacer",
    group: "basic",
    icon: "spacer",
    container: false,
    props: {},
    defaults: () => ({}),
    style: () => ({ desktop: { height: "48px" }, mobile: { height: "24px" } }),
    fields: [],
  }),
  def({
    type: "menu",
    group: "basic",
    icon: "menu",
    container: false,
    props: { menu: z.string().max(40), direction: z.enum(["row", "column"]) },
    defaults: () => ({ menu: "", direction: "row" }),
    fields: [{ key: "menu", kind: "menu" }, { key: "direction", kind: "select", options: ["row", "column"] }],
  }),
  def({
    type: "html",
    group: "basic",
    icon: "code",
    container: false,
    code: true,
    props: { code: z.string().max(HTML_LIMIT), height: z.number().int().min(0).max(5000), title: LText },
    defaults: () => ({ code: "", height: 0, title: {} }),
    fields: [{ key: "code", kind: "code" }, { key: "height", kind: "number", min: 0, max: 5000 }, { key: "title", kind: "text" }],
  }),
  // Layout ---------------------------------------------------------------------------------------
  def({
    type: "container",
    group: "layout",
    icon: "container",
    container: true,
    props: { tag: Tag, link: Link.optional() },
    defaults: () => ({ tag: "div" }),
    style: () => ({ desktop: { display: "flex", flexDirection: "column", gap: "16px", padding: pad("16px") } }),
    fields: [{ key: "tag", kind: "select", options: Tag.options }, fields.link],
  }),
  def({
    type: "section",
    group: "layout",
    icon: "section",
    container: true,
    props: { tag: Tag, boxed: z.boolean() },
    defaults: () => ({ tag: "section", boxed: true }),
    style: () => ({ desktop: { display: "flex", flexDirection: "column", gap: "24px", padding: ["48px", "16px", "48px", "16px"] }, mobile: { padding: ["32px", "16px", "32px", "16px"] } }),
    fields: [{ key: "tag", kind: "select", options: Tag.options }, { key: "boxed", kind: "toggle" }],
    inner: BOX_LAYOUT,
  }),
  def({
    type: "columns",
    group: "layout",
    icon: "columns",
    container: true,
    props: { tag: Tag },
    defaults: () => ({ tag: "div" }),
    style: () => ({ desktop: { display: "grid", gridColumns: 2, gap: "24px" }, mobile: { gridColumns: 1 } }),
    fields: [{ key: "tag", kind: "select", options: Tag.options }],
  }),
  def({
    type: "grid",
    group: "layout",
    icon: "grid",
    container: true,
    props: { tag: Tag },
    defaults: () => ({ tag: "div" }),
    style: () => ({ desktop: { display: "grid", gridColumns: 3, gap: "16px" }, tablet: { gridColumns: 2 }, mobile: { gridColumns: 1 } }),
    fields: [{ key: "tag", kind: "select", options: Tag.options }],
  }),
  def({
    type: "flexbox",
    group: "layout",
    icon: "flex",
    container: true,
    props: { tag: Tag },
    defaults: () => ({ tag: "div" }),
    style: () => ({ desktop: { display: "flex", flexDirection: "row", flexWrap: "wrap", gap: "16px", alignItems: "center" } }),
    fields: [{ key: "tag", kind: "select", options: Tag.options }],
  }),
  // Advanced -------------------------------------------------------------------------------------
  def({
    type: "gallery",
    group: "advanced",
    icon: "gallery",
    container: false,
    props: { images: z.array(z.object({ image: Img, alt: LText }).strict()).max(60), lightbox: z.boolean() },
    defaults: () => ({ images: [], lightbox: true }),
    style: () => ({ desktop: { display: "grid", gridColumns: 3, gap: "8px" }, mobile: { gridColumns: 2 } }),
    fields: [{ key: "images", kind: "list", item: [{ key: "image", kind: "image" }, { key: "alt", kind: "text" }], newItem: () => ({ alt: {} }) }, { key: "lightbox", kind: "toggle" }],
  }),
  def({
    type: "carousel",
    group: "advanced",
    icon: "carousel",
    container: false,
    props: {
      slides: z.array(z.object({ image: Img, alt: LText, caption: LText, link: Link.optional() }).strict()).max(30),
      autoplay: z.boolean(),
      interval: z.number().int().min(1000).max(20_000),
      arrows: z.boolean(),
      dots: z.boolean(),
    },
    defaults: () => ({ slides: [], autoplay: true, interval: 5000, arrows: true, dots: true }),
    style: () => ({ desktop: { aspectRatio: "21/9" }, mobile: { aspectRatio: "4/3" } }),
    fields: [
      { key: "slides", kind: "list", item: [{ key: "image", kind: "image" }, { key: "alt", kind: "text" }, { key: "caption", kind: "text" }, fields.link], newItem: () => ({ alt: {}, caption: {} }) },
      { key: "autoplay", kind: "toggle" },
      { key: "interval", kind: "number", min: 1000, max: 20_000 },
      { key: "arrows", kind: "toggle" },
      { key: "dots", kind: "toggle" },
    ],
  }),
  def({
    type: "tabs",
    group: "advanced",
    icon: "tabs",
    container: false,
    props: { items: z.array(z.object({ title: LText, content: LRich }).strict()).min(1).max(20) },
    defaults: () => ({
      items: [
        { title: { fa: "زبانه ۱", en: "Tab 1" }, content: { fa: [{ k: "p", c: [{ t: "محتوای زبانه اول" }] }], en: [{ k: "p", c: [{ t: "First tab content" }] }] } },
        { title: { fa: "زبانه ۲", en: "Tab 2" }, content: { fa: [{ k: "p", c: [{ t: "محتوای زبانه دوم" }] }], en: [{ k: "p", c: [{ t: "Second tab content" }] }] } },
      ],
    }),
    fields: [{ key: "items", kind: "list", item: [{ key: "title", kind: "text" }, { key: "content", kind: "rich" }], newItem: () => ({ title: {}, content: {} }) }],
  }),
  def({
    type: "accordion",
    group: "advanced",
    icon: "accordion",
    container: false,
    props: { items: z.array(z.object({ title: LText, content: LRich }).strict()).min(1).max(40), openFirst: z.boolean(), multiple: z.boolean() },
    defaults: () => ({
      items: [
        { title: { fa: "پرسش اول", en: "First question" }, content: { fa: [{ k: "p", c: [{ t: "پاسخ پرسش اول" }] }], en: [{ k: "p", c: [{ t: "First answer" }] }] } },
        { title: { fa: "پرسش دوم", en: "Second question" }, content: { fa: [{ k: "p", c: [{ t: "پاسخ پرسش دوم" }] }], en: [{ k: "p", c: [{ t: "Second answer" }] }] } },
      ],
      openFirst: true,
      multiple: false,
    }),
    fields: [
      { key: "items", kind: "list", item: [{ key: "title", kind: "text" }, { key: "content", kind: "rich" }], newItem: () => ({ title: {}, content: {} }) },
      { key: "openFirst", kind: "toggle" },
      { key: "multiple", kind: "toggle" },
    ],
  }),
  def({
    type: "iconBox",
    group: "advanced",
    icon: "award",
    container: false,
    props: { icon: Icon, title: LText, text: LLong, link: Link.optional(), layout: z.enum(["top", "start"]) },
    defaults: () => ({ icon: "shield", title: { fa: "ضمانت اصالت کالا", en: "Genuine parts" }, text: { fa: "توضیح کوتاه این ویژگی", en: "A short description" }, layout: "top" }),
    style: () => ({ desktop: { textAlign: "center", padding: pad("24px"), radius: pad("16px"), background: "var(--card)" } }),
    fields: [{ key: "icon", kind: "icon" }, { key: "title", kind: "text" }, { key: "text", kind: "textarea" }, { key: "layout", kind: "select", options: ["top", "start"] }, fields.link],
  }),
  def({
    type: "testimonials",
    group: "advanced",
    icon: "quote",
    container: false,
    props: { items: z.array(z.object({ quote: LLong, name: LText, role: LText, image: Img.optional(), rating: z.number().int().min(0).max(5) }).strict()).max(30) },
    defaults: () => ({ items: [{ quote: { fa: "متن نظر مشتری", en: "Customer review" }, name: { fa: "نام مشتری", en: "Customer name" }, role: {}, rating: 5 }] }),
    style: () => ({ desktop: { display: "grid", gridColumns: 3, gap: "16px" }, tablet: { gridColumns: 2 }, mobile: { gridColumns: 1 } }),
    fields: [
      {
        key: "items",
        kind: "list",
        item: [{ key: "quote", kind: "textarea" }, { key: "name", kind: "text" }, { key: "role", kind: "text" }, { key: "image", kind: "image" }, { key: "rating", kind: "number", min: 0, max: 5 }],
        newItem: () => ({ quote: {}, name: {}, role: {}, rating: 5 }),
      },
    ],
  }),
  def({
    type: "countdown",
    group: "advanced",
    icon: "countdown",
    container: false,
    props: { until: z.iso.datetime({ offset: true }).or(z.literal("")), expired: LText, showSeconds: z.boolean() },
    defaults: () => ({ until: "", expired: { fa: "زمان به پایان رسید", en: "Time is up" }, showSeconds: true }),
    style: () => ({ desktop: { fontSize: "28px", fontWeight: 700, textAlign: "center" } }),
    fields: [{ key: "until", kind: "datetime" }, { key: "showSeconds", kind: "toggle" }, { key: "expired", kind: "text" }],
  }),
  def({
    type: "contactForm",
    group: "advanced",
    icon: "form",
    container: false,
    props: { name: Field3, phone: Field3, email: Field3, subject: Field3, message: Field3, submit: LText, success: LText },
    defaults: () => ({ name: "required", phone: "required", email: "optional", subject: "off", message: "required", submit: { fa: "ارسال پیام", en: "Send" }, success: { fa: "پیام شما رسید. به‌زودی پاسخ می‌دهیم.", en: "Thank you, we will reply soon." } }),
    fields: [
      { key: "name", kind: "select", options: Field3.options },
      { key: "phone", kind: "select", options: Field3.options },
      { key: "email", kind: "select", options: Field3.options },
      { key: "subject", kind: "select", options: Field3.options },
      { key: "message", kind: "select", options: Field3.options },
      { key: "submit", kind: "text" },
      { key: "success", kind: "text" },
    ],
  }),
  def({
    type: "searchBar",
    group: "advanced",
    icon: "search",
    container: false,
    props: { placeholder: LText, button: LText },
    defaults: () => ({ placeholder: {}, button: {} }),
    fields: [{ key: "placeholder", kind: "text" }, { key: "button", kind: "text" }],
  }),
  def({
    type: "customHtml",
    group: "advanced",
    icon: "html",
    container: false,
    code: true,
    props: { html: z.string().max(HTML_LIMIT) },
    defaults: () => ({ html: "" }),
    fields: [{ key: "html", kind: "html" }],
  }),
  // Store ----------------------------------------------------------------------------------------
  def({
    type: "productGrid",
    group: "commerce",
    icon: "grid",
    container: false,
    data: true,
    props: { source: z.enum(["latest", "category", "picked"]), category: Slug.optional(), products: z.array(Slug).max(48), count: z.number().int().min(1).max(48) },
    defaults: () => ({ source: "latest", products: [], count: 8 }),
    fields: [
      { key: "source", kind: "select", options: ["latest", "category", "picked"] },
      { key: "category", kind: "category", when: { key: "source", is: ["category"] } },
      { key: "products", kind: "products", when: { key: "source", is: ["picked"] } },
      { key: "count", kind: "number", min: 1, max: 48 },
    ],
  }),
  def({ type: "productImage", group: "commerce", icon: "image", container: false, data: true, props: { product: Slug.optional() }, defaults: () => ({}), fields: [fields.product], inner: MEDIA_INNER }),
  def({
    type: "productTitle",
    group: "commerce",
    icon: "heading",
    container: false,
    data: true,
    props: { product: Slug.optional(), tag: z.enum(["h1", "h2", "h3", "p"]) },
    defaults: () => ({ tag: "h1" }),
    style: () => ({ desktop: { fontSize: "24px", fontWeight: 700 } }),
    fields: [fields.product, { key: "tag", kind: "select", options: ["h1", "h2", "h3", "p"] }],
  }),
  def({
    type: "productPrice",
    group: "commerce",
    icon: "tag",
    container: false,
    data: true,
    props: { product: Slug.optional() },
    defaults: () => ({}),
    style: () => ({ desktop: { fontSize: "20px", fontWeight: 700 } }),
    fields: [fields.product],
  }),
  def({ type: "addToCart", group: "commerce", icon: "cart", container: false, data: true, props: { product: Slug.optional() }, defaults: () => ({}), fields: [fields.product] }),
  def({
    type: "productCategories",
    group: "commerce",
    icon: "package",
    container: false,
    data: true,
    props: { count: z.number().int().min(1).max(48), layout: z.enum(["boxes", "list"]) },
    defaults: () => ({ count: 3, layout: "boxes" }),
    fields: [{ key: "count", kind: "number", min: 1, max: 48 }, { key: "layout", kind: "select", options: ["boxes", "list"] }],
  }),
  def({ type: "productGallery", group: "commerce", icon: "gallery", container: false, data: true, props: { product: Slug.optional() }, defaults: () => ({}), fields: [fields.product] }),
  def({
    type: "relatedProducts",
    group: "commerce",
    icon: "grid",
    container: false,
    data: true,
    props: { product: Slug.optional(), count: z.number().int().min(1).max(24) },
    defaults: () => ({ count: 4 }),
    fields: [fields.product, { key: "count", kind: "number", min: 1, max: 24 }],
  }),
  // A built-in part of a store page (header, cart, checkout...): it keeps all of its function.
  def({ type: "native", group: "native", icon: "native", container: false, hidden: true, props: { key: z.string().max(60) }, defaults: () => ({ key: "" }), fields: [] }),
];

export type ElementType = string;
const BY_TYPE = new Map(ELEMENTS.map((e) => [e.type, e]));
export const elementDef = (type: string): ElementDef | undefined => BY_TYPE.get(type);
export const ELEMENT_GROUPS: readonly ElementGroup[] = ["basic", "layout", "advanced", "commerce"];
