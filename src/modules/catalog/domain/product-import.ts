/**
 * Product import from an Excel (.xlsx) or CSV file: reading the file and
 * checking each row. Pure, no I/O: the service looks up categories and SKUs
 * and passes them in.
 *
 * The file has five columns (owner's format, 2026-12-07), in this order:
 *   کد کالا | اسم محصول | اسم انگلیسی محصول | دسته بندی | قیمت به تومان
 * The first row may name them (Persian or English names, any order); when
 * no cell of the first row is a known column name, the file has no header
 * and the columns are read in the order above.
 *
 * Only the product code is required: it is the key, so an existing code
 * updates that product and a new one creates a draft product. Every other
 * cell may be empty; an empty cell leaves the value empty on a new product
 * and unchanged on an existing one. The admin fills in the rest later in
 * the Products screen. The category is read as text and matched against the
 * store's categories by name (tolerant of Arabic/Persian letters, spaces,
 * half-spaces and small typos); a category that cannot be matched is
 * reported and the product is left without one.
 */
import { MoneyError, parseMoneyInput } from "@/lib/money";
import { normalizeForSearch, toEnDigits } from "@/lib/persian-text";
import { looksLikeXlsx, readXlsx } from "@/lib/xlsx";
import { skuSchema } from "./catalog-input";

export const IMPORT_COLUMNS = ["sku", "title_fa", "title_en", "category", "price"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

/** Version of the row data stored with a job; rows of older files are not applied. */
export const IMPORT_FORMAT = 2;

export const IMPORT_LIMITS = { bytes: 5 * 1024 * 1024, rows: 5000, cell: 2000, fields: 40 } as const;

/** Header names accepted for each column (compared with {@link headerKey}). The first is the template's. */
export const IMPORT_HEADERS: Record<ImportColumn, readonly string[]> = {
  sku: ["کد کالا", "کد", "کد محصول", "sku"],
  title_fa: ["اسم محصول", "نام محصول", "اسم کالا", "نام کالا", "اسم فارسی محصول", "نام فارسی", "title_fa"],
  title_en: ["اسم انگلیسی محصول", "نام انگلیسی محصول", "اسم انگلیسی", "نام انگلیسی", "title_en"],
  category: ["دسته بندی", "دسته", "category"],
  price: ["قیمت به تومان", "قیمت (تومان)", "قیمت تومان", "قیمت", "price"],
};

/** Letters and digits only, normalized: "دسته‌بندی", "دسته بندي" and "دسته  بندی" are the same key. */
export function headerKey(text: string): string {
  return normalizeForSearch(text).replace(/[^\p{L}\p{N}]/gu, "");
}

const HEADER_LOOKUP = new Map(IMPORT_COLUMNS.flatMap((column) => IMPORT_HEADERS[column].map((name) => [headerKey(name), column] as const)));

/** One row as read from the file: every column, "" when empty. */
export type ImportCells = Record<ImportColumn, string>;
export interface ImportFileRow {
  /** Line in the spreadsheet: data in a file with a header starts at row 2. */
  rowNumber: number;
  cells: ImportCells;
}

export type ImportFileError =
  | "not_utf8"
  | "empty"
  | "malformed"
  | "too_many_columns"
  | "too_many_rows"
  | "unknown_column"
  | "missing_column"
  | "duplicate_column"
  | "not_xlsx"
  | "old_or_locked"
  | "too_large";

/** Strict UTF-8 (a file saved in another encoding is refused, not misread). The BOM Excel adds is dropped. */
export function decodeCsv(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * RFC 4180 CSV: comma separated, fields in double quotes may hold commas,
 * line breaks and "" for a quote. Accepts CRLF, LF or CR line ends.
 * Returns null for a quote left open or text after a closing quote, and
 * "too_wide" as soon as a row has more than `maxFields` fields (so a line of
 * a million commas costs nothing later).
 */
export function parseCsv(text: string, maxFields = Infinity): string[][] | null | "too_wide" {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === ",") {
      if (row.length + 1 >= maxFields) return "too_wide";
      row.push(field);
      field = "";
      afterQuote = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      afterQuote = false;
    } else if (afterQuote) {
      return null;
    } else if (c === '"' && field === "") {
      quoted = true;
    } else {
      field += c;
    }
  }
  if (quoted) return null;
  if (field !== "" || row.length > 0 || afterQuote) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const isBlank = (cells: readonly string[]) => cells.every((c) => c.trim() === "");
// OLE2 compound file: an old .xls workbook, or an .xlsx saved with a password.
const isOleFile = (bytes: Uint8Array) => bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

/** The file's cells as rows of text (table[i] is spreadsheet row i + 1). */
function readTable(bytes: Uint8Array): { table: string[][] } | { error: ImportFileError } {
  if (isOleFile(bytes)) return { error: "old_or_locked" };
  if (looksLikeXlsx(bytes)) {
    const sheet = readXlsx(bytes, { maxRows: 100_000, maxColumns: IMPORT_LIMITS.fields, maxCellChars: IMPORT_LIMITS.cell * 2 });
    if ("error" in sheet) return { error: sheet.error === "encrypted" ? "old_or_locked" : sheet.error === "no_sheet" ? "empty" : sheet.error };
    if (sheet.truncated) return { error: "too_many_rows" };
    return { table: sheet.rows };
  }
  const text = decodeCsv(bytes);
  if (text === null) return { error: "not_utf8" };
  const table = parseCsv(text, IMPORT_LIMITS.fields);
  if (table === null) return { error: "malformed" };
  if (table === "too_wide") return { error: "too_many_columns" };
  // Every cell is cut before any further work, so one huge cell costs nothing later.
  return { table: table.map((row) => row.map((cell) => cell.slice(0, IMPORT_LIMITS.cell * 2))) };
}

/** Reads the whole file: header (when there is one), then one entry per non-empty row. */
export function readImportFile(bytes: Uint8Array): { rows: ImportFileRow[] } | { error: ImportFileError; detail?: string } {
  const read = readTable(bytes);
  if ("error" in read) return read;
  const { table } = read;
  const firstIndex = table.findIndex((r) => !isBlank(r));
  if (firstIndex === -1) return { error: "empty" };
  const first = table[firstIndex]!;

  let positions: { name: ImportColumn; index: number }[];
  let dataStart: number;
  const named = first.map((cell) => (cell.trim() === "" ? null : (HEADER_LOOKUP.get(headerKey(cell)) ?? undefined)));
  if (!named.some((n) => n !== null && n !== undefined)) {
    // No known column name in the first row: no header, columns in the template's order.
    positions = IMPORT_COLUMNS.map((name, index) => ({ name, index }));
    dataStart = firstIndex;
  } else {
    const seen = new Set<ImportColumn>();
    positions = [];
    for (let index = 0; index < named.length; index++) {
      const name = named[index];
      if (name === null) continue;
      if (name === undefined) return { error: "unknown_column", detail: first[index]!.trim().slice(0, 50) };
      if (seen.has(name)) return { error: "duplicate_column", detail: first[index]!.trim().slice(0, 50) };
      seen.add(name);
      positions.push({ name, index });
    }
    if (!seen.has("sku")) return { error: "missing_column", detail: IMPORT_HEADERS.sku[0] };
    dataStart = firstIndex + 1;
  }

  const rows: ImportFileRow[] = [];
  for (let i = dataStart; i < table.length; i++) {
    const raw = table[i]!;
    if (isBlank(raw)) continue;
    if (rows.length >= IMPORT_LIMITS.rows) return { error: "too_many_rows" };
    const cells = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, ""])) as ImportCells;
    for (const { name, index } of positions) cells[name] = (raw[index] ?? "").replace(/\s+/g, " ").trim().slice(0, IMPORT_LIMITS.cell);
    rows.push({ rowNumber: i + 1, cells });
  }
  if (rows.length === 0) return { error: "empty" };
  return { rows };
}

// ---------------------------------------------------------------------------
// Categories by name
// ---------------------------------------------------------------------------

export interface CategoryOption {
  id: string;
  /** Persian name, shown in the report. */
  name: string;
  /** Every name and slug it may be written as (both languages). */
  labels: readonly string[];
  /** A main (top-level) category; only these are matched with typos. */
  isRoot: boolean;
}

function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/**
 * Finds the category a text names. In order: the exact name or slug of any
 * category (a main category wins over a sub-category with the same name);
 * then, among main categories only, a name within a typo or two, or one that
 * starts with what was typed ("لوازم مصرفی" for "لوازم مصرفی موتورسیکلت").
 * Anything that could mean two categories matches none.
 */
export function categoryMatcher(categories: readonly CategoryOption[]): (text: string) => CategoryOption | null {
  const exact = new Map<string, CategoryOption[]>();
  for (const category of categories) {
    for (const label of new Set(category.labels.map(headerKey))) {
      if (label === "") continue;
      exact.set(label, [...(exact.get(label) ?? []), category]);
    }
  }
  const roots = categories.flatMap((c) => (c.isRoot ? [...new Set(c.labels.map(headerKey))].filter((k) => k !== "").map((key) => ({ key, category: c })) : []));
  const unique = (found: readonly CategoryOption[]) => {
    const ids = new Set(found.map((c) => c.id));
    return ids.size === 1 ? found[0]! : null;
  };
  const cache = new Map<string, CategoryOption | null>();
  return (text: string) => {
    const key = headerKey(text);
    if (key === "") return null;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    let match: CategoryOption | null = null;
    const same = exact.get(key);
    if (same) {
      const rootsOnly = same.filter((c) => c.isRoot);
      match = unique(rootsOnly.length > 0 ? rootsOnly : same);
    } else {
      const limit = key.length <= 4 ? 0 : key.length <= 8 ? 1 : 2;
      let best = limit + 1;
      let found: CategoryOption[] = [];
      for (const root of roots) {
        const d = distance(key, root.key, limit);
        if (d < best) {
          best = d;
          found = [root.category];
        } else if (d === best && d <= limit) {
          found.push(root.category);
        }
      }
      if (best <= limit) match = unique(found);
      else if (key.length >= 4) match = unique(roots.filter((r) => r.key.startsWith(key)).map((r) => r.category));
    }
    cache.set(key, match);
    return match;
  };
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** What the service knows about the catalog when it checks a row. */
export interface ImportLookups {
  category: (text: string) => CategoryOption | null;
  /** Normalized SKU of an existing variant: its product and whether it is the product's main variant. */
  existingSku: ReadonlyMap<string, { productId: string; isDefault: boolean }>;
}

export interface CheckedRow {
  action: "create" | "update";
  sku: string;
  skuNormalized: string;
  productId: string | null;
  titleFa: string;
  titleEn: string;
  /** Null: none given or none matched (a new product has no category, an existing one keeps its own). */
  category: { id: string; name: string } | null;
  /** In Rial; null when the cell is empty (a new product is unpriced, an existing one keeps its price). */
  price: bigint | null;
  /** Notes for the report; the row is still imported. Keys under AdminImports.rowErrors. */
  warnings: string[];
}

const MAX_PRICE_RIAL = 10n ** 15n;

/** Price typed in Toman: Persian, Arabic or ASCII digits, thousands separators, an optional "تومان" after it. */
export function parseTomanPrice(input: string): bigint | "invalid" | null {
  const text = toEnDigits(input)
    .replace(/(تومان|تومن|toman)\.?$/i, "")
    .trim();
  if (text === "") return null;
  try {
    const value = parseMoneyInput(text, "toman");
    if (value === 0n) return null;
    return value < 0n || value > MAX_PRICE_RIAL ? "invalid" : value;
  } catch (error) {
    if (error instanceof MoneyError) return "invalid";
    throw error;
  }
}

/**
 * Checks one row against the catalog. Errors (the row is not imported) and
 * warnings (it is) are translation keys under AdminImports.rowErrors; every
 * problem in the row is listed, so one pass over the report fixes the file.
 * A code already used by an earlier row of the same file is an error (the
 * later row would overwrite the earlier one).
 */
export function checkRow(cells: ImportCells, lookups: ImportLookups, skusInFile: Set<string>): { row: CheckedRow } | { errors: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sku = skuSchema.safeParse(cells.sku);
  const skuNormalized = sku.success ? sku.data.skuNormalized : null;
  if (!sku.success) errors.push(cells.sku === "" ? "sku_required" : "invalid_sku");
  else if (skusInFile.has(sku.data.skuNormalized)) errors.push("duplicate_sku");
  const existing = skuNormalized ? lookups.existingSku.get(skuNormalized) : undefined;
  if (existing && !existing.isDefault) errors.push("sku_is_variant");
  const action: CheckedRow["action"] = existing ? "update" : "create";

  if (cells.title_fa.length > 250 || cells.title_en.length > 250) errors.push("title_too_long");
  if (action === "create" && cells.title_fa === "") warnings.push(cells.title_en === "" ? "name_from_sku" : "name_from_en");

  const match = cells.category === "" ? null : lookups.category(cells.category);
  if (cells.category !== "" && !match) warnings.push(action === "create" ? "category_not_found" : "category_not_found_kept");
  else if (cells.category === "" && action === "create") warnings.push("no_category");

  const price = parseTomanPrice(cells.price);
  if (price === "invalid") errors.push("invalid_price");
  else if (price === null && action === "create") warnings.push("no_price");

  if (skuNormalized) skusInFile.add(skuNormalized);
  if (errors.length > 0 || !sku.success || price === "invalid") return { errors: [...new Set(errors)] };
  return {
    row: {
      action,
      sku: sku.data.sku,
      skuNormalized: sku.data.skuNormalized,
      productId: existing?.productId ?? null,
      titleFa: cells.title_fa,
      titleEn: cells.title_en,
      category: match ? { id: match.id, name: match.name } : null,
      price,
      warnings,
    },
  };
}
