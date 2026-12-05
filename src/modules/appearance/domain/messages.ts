import { messageArgs, toIcu, type LookDocument } from "./document";
import { pageOffersText, type PageKey } from "./registry";

/**
 * Translation messages and the editor's wording overrides. Pure.
 */

export type Messages = { [key: string]: string | Messages };

/** The message at a dotted key, or null when it is missing or not a string. */
export function messageAt(messages: Messages, key: string): string | null {
  let node: string | Messages | undefined = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return null;
    node = node[part];
  }
  return typeof node === "string" ? node : null;
}

/** Every string message as [dotted key, text], in file order. */
export function flatten(messages: Messages, prefix = ""): [string, string][] {
  return Object.entries(messages).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === "string" ? [[key, v] as [string, string]] : flatten(v, key);
  });
}

/** The messages a page's editor offers: plain text only (no plural, select or markup). */
export function editableTexts(page: PageKey, fa: Messages, en: Messages): { key: string; fa: string; en: string }[] {
  return flatten(fa)
    .filter(([key, text]) => pageOffersText(page, key) && messageArgs(text) !== null)
    .map(([key, text]) => ({ key, fa: text, en: messageAt(en, key) ?? "" }))
    .filter((t) => messageArgs(t.en) !== null);
}

/**
 * The messages with the document's wording put in place for one language.
 * Only keys that exist as plain-text messages are replaced (the document was
 * validated on save; this keeps a stale key harmless). Copies only the
 * branches it changes.
 */
export function withOverrides(messages: Messages, text: LookDocument["text"], locale: "fa" | "en"): Messages {
  let out = messages;
  for (const [key, value] of Object.entries(text)) {
    const v = value[locale];
    if (!v) continue;
    const original = messageAt(messages, key);
    if (original === null || messageArgs(original) === null) continue;
    out = setAt(out, key.split("."), toIcu(v));
  }
  return out;
}

function setAt(node: Messages, path: string[], value: string): Messages {
  const [head, ...rest] = path;
  if (head === undefined) return node;
  const child = node[head];
  if (rest.length === 0) return { ...node, [head]: value };
  if (typeof child !== "object") return node;
  return { ...node, [head]: setAt(child, rest, value) };
}
