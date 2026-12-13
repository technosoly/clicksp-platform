/**
 * The text of a product post. Pure: the service passes the product's Persian
 * texts, its code, formatted prices (src/lib/money), the product's address
 * and the wording from the translation messages.
 *
 * - Telegram: HTML parse mode (https://core.telegram.org/bots/api#html-style),
 *   only <b>, <s> and <a>; the product's own text is escaped. The text is the
 *   caption of the photo album (at most 1024 characters as Telegram counts
 *   them, after reading the HTML). What doesn't fit (the description first,
 *   then the price list) goes into a second message, a reply to the album
 *   (at most 4096 characters).
 * - Bale: its Bot API has no parse_mode and can't edit a caption, so the
 *   whole text is one message after the photos (at most 4096 characters); it
 *   reads *bold* and [text](link) (https://docs.bale.ai), so those marks are
 *   taken out of the product's own text.
 *
 * The description's size marks are taken out (src/lib/rich-text); its dot
 * and star points stay as "•" and "★" lines. A product with more than one
 * version on sale lists each as "name: price".
 */

import { descriptionToPlainText } from "@/lib/rich-text";

export interface PostPrice {
  /** Persian name of the version (model · colour), or its code when it has none. */
  name: string;
  /** Formatted, e.g. "۱۲۰٬۰۰۰ تومان". */
  price: string;
  /** Formatted price before the discount, only when higher than the price. */
  compareAtPrice: string | null;
}

export interface PostProduct {
  title: string;
  /** The description as stored (rich-text markup), or null. */
  description: string | null;
  /** Product code (the main version's SKU). */
  code: string;
  /** Versions on sale, the main one first. One entry: a single price line. */
  prices: PostPrice[];
  url: string;
}

export interface PostWording {
  /** Label before the product code, e.g. "کد کالا:". */
  code: string;
  /** Label before the price of a single-version product. */
  price: string;
  /** Label for the price before the discount (Bale, which has no strikethrough). */
  priceBefore: string;
  /** Text of the link to the product page. */
  link: string;
}

export interface TelegramPostText {
  /** Caption of the album (or the whole text when the product has no photo). */
  caption: string;
  /** What didn't fit in the caption, sent as a reply; null when everything fits. */
  rest: string | null;
}

export const CAPTION_LIMIT = 1024;
export const MESSAGE_LIMIT = 4096;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeHtml(text).replace(/"/g, "&quot;");
/** Bale's formatting marks, taken out of shop text so a title can't break the post. */
const plainForBale = (text: string) => text.replace(/[*_[\]`~]/g, " ").replace(/ {2,}/g, " ").trim();
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const length = (text: string) => [...text].length;

/** Cuts text to at most `max` characters at a word boundary when it can, with an ellipsis. */
export function shorten(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  if (max <= 1) return "";
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A block of the post: its HTML and the text Telegram counts. */
interface Block {
  html: string;
  plain: string;
}

const join = (blocks: Block[]) => ({ html: blocks.map((b) => b.html).join("\n\n"), plain: blocks.map((b) => b.plain).join("\n\n") });

function priceBlock(product: PostProduct, wording: PostWording): Block {
  const amount = (p: PostPrice): Block =>
    p.compareAtPrice ? { html: `<s>${escapeHtml(p.compareAtPrice)}</s> ${escapeHtml(p.price)}`, plain: `${p.compareAtPrice} ${p.price}` } : { html: escapeHtml(p.price), plain: p.price };
  if (product.prices.length <= 1) {
    const a = amount(product.prices[0] ?? { name: "", price: "", compareAtPrice: null });
    return { html: `${escapeHtml(wording.price)} ${a.html}`, plain: `${wording.price} ${a.plain}` };
  }
  const lines = product.prices.map((p) => {
    const a = amount(p);
    const name = oneLine(p.name);
    return { html: `${escapeHtml(name)}: ${a.html}`, plain: `${name}: ${a.plain}` };
  });
  return { html: lines.map((l) => l.html).join("\n"), plain: lines.map((l) => l.plain).join("\n") };
}

/** Fits a description block into `room` characters (Telegram's count), or drops it. */
function descriptionBlock(description: string, room: number): Block | null {
  if (!description || room < 20) return null;
  const text = shorten(description, room);
  return { html: escapeHtml(text), plain: text };
}

export function telegramPost(product: PostProduct, wording: PostWording, limit = CAPTION_LIMIT): TelegramPostText {
  const title: Block = { html: `<b>${escapeHtml(oneLine(product.title))}</b>`, plain: oneLine(product.title) };
  const code: Block = { html: `${escapeHtml(wording.code)} ${escapeHtml(product.code)}`, plain: `${wording.code} ${product.code}` };
  const prices = priceBlock(product, wording);
  const link: Block = { html: `<a href="${escapeAttribute(product.url)}">${escapeHtml(wording.link)}</a>`, plain: wording.link };
  const description = descriptionToPlainText(product.description).trim();

  // 1. Everything in the caption.
  const all = join([title, code, ...(description ? [{ html: escapeHtml(description), plain: description }] : []), prices, link]);
  if (length(all.plain) <= limit) return { caption: all.html, rest: null };

  // 2. Without the description: it goes into the reply.
  const short = join([title, code, prices, link]);
  if (length(short.plain) <= limit) {
    const desc = descriptionBlock(description, MESSAGE_LIMIT);
    return { caption: short.html, rest: desc ? desc.html : null };
  }

  // 3. Many versions: the caption keeps the title, code and link; the reply holds the prices and the description.
  const caption = join([title, code, link]);
  const pricesFit = length(prices.plain) <= MESSAGE_LIMIT ? prices : { html: escapeHtml(shorten(prices.plain, MESSAGE_LIMIT)), plain: shorten(prices.plain, MESSAGE_LIMIT) };
  const desc = descriptionBlock(description, MESSAGE_LIMIT - length(pricesFit.plain) - 2);
  return { caption: caption.html, rest: join([pricesFit, ...(desc ? [desc] : [])]).html };
}

export function balePost(product: PostProduct, wording: PostWording, limit = MESSAGE_LIMIT): string {
  const title = plainForBale(oneLine(product.title));
  const priceLines =
    product.prices.length <= 1
      ? [`${wording.price} ${product.prices[0]?.price ?? ""}`, ...(product.prices[0]?.compareAtPrice ? [`${wording.priceBefore} ${product.prices[0].compareAtPrice}`] : [])]
      : product.prices.map((p) => `${plainForBale(oneLine(p.name))}: ${p.price}${p.compareAtPrice ? ` (${wording.priceBefore} ${p.compareAtPrice})` : ""}`);
  const build = (description: string) =>
    [`*${title}*`, `${wording.code} ${plainForBale(product.code)}`, ...(description ? [description] : []), priceLines.join("\n"), `[${plainForBale(wording.link)}](${product.url})`].join("\n\n");
  const description = plainForBale(descriptionToPlainText(product.description).trim());
  const without = build("");
  if (!description) return shorten(without, limit);
  const room = limit - length(without) - 2;
  return room < 20 ? shorten(without, limit) : build(shorten(description, room));
}
