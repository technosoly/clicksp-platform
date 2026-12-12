/**
 * The text of a product post. Pure: the service passes the product's Persian
 * texts, formatted prices (src/lib/money), the product's address and the
 * wording from the translation messages.
 *
 * - Telegram: HTML parse mode (https://core.telegram.org/bots/api#html-style),
 *   only <b>, <s> and <a>; the product's own text is escaped.
 * - Bale: its Bot API has no parse_mode; it reads *bold* and [text](link)
 *   (https://docs.bale.ai), so those marks are taken out of the product's own
 *   text.
 *
 * The description's size marks are taken out (src/lib/rich-text); its dot
 * and star points stay as "•" and "★" lines.
 *
 * A photo caption holds at most 1024 characters in both messengers; the short
 * description is shortened to fit, never the title, price or link.
 */

import { descriptionToPlainText } from "@/lib/rich-text";

export interface PostProduct {
  title: string;
  shortDescription: string | null;
  /** Formatted, e.g. "۱۲۰٬۰۰۰ تومان". */
  price: string;
  /** Formatted price before the discount, only when higher than the price. */
  compareAtPrice: string | null;
  url: string;
}

export interface PostWording {
  /** "Price: {price}" style label, without the amount. */
  price: string;
  /** Label for the price before the discount. */
  priceBefore: string;
  /** Text of the link to the product page. */
  link: string;
}

export const CAPTION_LIMIT = 1024;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeHtml(text).replace(/"/g, "&quot;");
/** Bale's formatting marks, taken out of shop text so a title can't break the post. */
const plainForBale = (text: string) => text.replace(/[*_[\]`~]/g, " ").replace(/ {2,}/g, " ").trim();
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Cuts text to at most `max` characters at a word boundary when it can, with an ellipsis. */
export function shorten(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  if (max <= 1) return "";
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

interface Built {
  text: string;
  /** Length as the messenger counts it (Telegram: after the HTML is read). */
  visible: number;
}

function fit(build: (description: string) => Built, description: string, limit: number): string {
  const without = build("");
  if (!description) return without.text;
  // Room left for the description and the blank line before it.
  const room = limit - without.visible - 2;
  if (room < 20) return without.text;
  return build(shorten(description, room)).text;
}

const length = (text: string) => [...text].length;

export function telegramCaption(product: PostProduct, wording: PostWording, limit = CAPTION_LIMIT): string {
  const title = oneLine(product.title);
  const priceLine = product.compareAtPrice ? `${wording.price} <s>${escapeHtml(product.compareAtPrice)}</s> ${escapeHtml(product.price)}` : `${wording.price} ${escapeHtml(product.price)}`;
  const priceVisible = product.compareAtPrice ? `${wording.price} ${product.compareAtPrice} ${product.price}` : `${wording.price} ${product.price}`;
  const build = (description: string): Built => {
    const parts = [`<b>${escapeHtml(title)}</b>`, ...(description ? [escapeHtml(description)] : []), `${priceLine}\n<a href="${escapeAttribute(product.url)}">${escapeHtml(wording.link)}</a>`];
    const visible = [title, ...(description ? [description] : []), `${priceVisible}\n${wording.link}`];
    return { text: parts.join("\n\n"), visible: length(visible.join("\n\n")) };
  };
  return fit(build, descriptionToPlainText(product.shortDescription), limit);
}

export function baleCaption(product: PostProduct, wording: PostWording, limit = CAPTION_LIMIT): string {
  const title = plainForBale(oneLine(product.title));
  const lines = [`${wording.price} ${product.price}`, ...(product.compareAtPrice ? [`${wording.priceBefore} ${product.compareAtPrice}`] : [])];
  const build = (description: string): Built => {
    const text = [`*${title}*`, ...(description ? [description] : []), `${lines.join("\n")}\n[${plainForBale(wording.link)}](${product.url})`].join("\n\n");
    return { text, visible: length(text) };
  };
  return fit(build, plainForBale(descriptionToPlainText(product.shortDescription)), limit);
}
