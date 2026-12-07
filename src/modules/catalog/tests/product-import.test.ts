import { describe, expect, it } from "vitest";
import { readXlsx, writeXlsx } from "@/lib/xlsx";
import {
  categoryMatcher,
  checkRow,
  decodeCsv,
  IMPORT_COLUMNS,
  parseCsv,
  parseTomanPrice,
  readImportFile,
  type CategoryOption,
  type ImportCells,
  type ImportLookups,
} from "../domain/product-import";

const utf8 = (text: string) => new TextEncoder().encode(text);
const HEADER = ["کد کالا", "اسم محصول", "اسم انگلیسی محصول", "دسته بندی", "قیمت به تومان"];

const CONSUMABLES = "0190a1a2-0000-7000-8000-000000000001";
const BODY = "0190a1a2-0000-7000-8000-000000000002";
const ACCESSORIES = "0190a1a2-0000-7000-8000-000000000004";
const SUB = "0190a1a2-0000-7000-8000-000000000005";
const PRODUCT = "0190a1a2-0000-7000-8000-000000000003";

// Category names as the store owner gave them; test data only, nothing is seeded.
const categories: CategoryOption[] = [
  { id: CONSUMABLES, name: "لوازم مصرفی موتورسیکلت", labels: ["لوازم مصرفی موتورسیکلت", "consumables", "لوازم-مصرفی-موتورسیکلت"], isRoot: true },
  { id: BODY, name: "لوازم بدنه موتور سیکلت", labels: ["لوازم بدنه موتور سیکلت", "body-parts"], isRoot: true },
  { id: ACCESSORIES, name: "اکسسوری ها", labels: ["اکسسوری ها", "accessories"], isRoot: true },
  { id: SUB, name: "لنت ترمز", labels: ["لنت ترمز"], isRoot: false },
];

const lookups: ImportLookups = {
  category: categoryMatcher(categories),
  existingSku: new Map([
    ["BP100", { productId: PRODUCT, isDefault: true }],
    ["BP100RED", { productId: PRODUCT, isDefault: false }],
  ]),
};

const cells = (over: Partial<ImportCells>): ImportCells => ({ ...(Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, ""])) as ImportCells), ...over });

describe("xlsx", () => {
  it("reads back what it writes, by sheet position, with Persian text and gaps", () => {
    const bytes = writeXlsx([
      { name: "کالاها", rows: [HEADER, ["A1", "لنت <جلو> & \"عقب\"", "", "اکسسوری ها", "120000"], [], ["B2"]], rtl: true, header: true },
      { name: "راهنما", rows: [["ignored"]] },
    ]);
    const read = readXlsx(bytes);
    expect(read).toEqual({
      rows: [HEADER, ["A1", 'لنت <جلو> & "عقب"', "", "اکسسوری ها", "120000"], [], ["B2"]],
      truncated: false,
    });
  });

  it("refuses files that are not xlsx and stops at the row limit", () => {
    expect(readXlsx(utf8("sku,title"))).toEqual({ error: "not_xlsx" });
    const bytes = writeXlsx([{ name: "s", rows: [["a"], ["b"], ["c"]] }]);
    expect(readXlsx(bytes, { maxRows: 2 })).toMatchObject({ truncated: true });
    expect(readXlsx(bytes, { partBytes: 10 })).toEqual({ error: "too_large" });
  });
});

describe("reading the file", () => {
  it("reads the five columns from an Excel file with a Persian header", () => {
    const bytes = writeXlsx([{ name: "s", rows: [HEADER, ["BP-100", "لنت جلو", "Front pads", "لوازم مصرفی موتورسیکلت", "۱۲۰٬۰۰۰"], [], ["BP-200"]] }]);
    expect(readImportFile(bytes)).toEqual({
      rows: [
        { rowNumber: 2, cells: { sku: "BP-100", title_fa: "لنت جلو", title_en: "Front pads", category: "لوازم مصرفی موتورسیکلت", price: "۱۲۰٬۰۰۰" } },
        { rowNumber: 4, cells: cells({ sku: "BP-200" }) },
      ],
    });
  });

  it("accepts header spelling variants, any order and English names; no header means the template's order", () => {
    const csv = utf8("﻿قیمت (تومان),دسته‌بندي,کد کالا\r\n1000,اکسسوری,X1\r\n");
    expect(readImportFile(csv)).toEqual({ rows: [{ rowNumber: 2, cells: cells({ sku: "X1", category: "اکسسوری", price: "1000" }) }] });
    expect(readImportFile(utf8("sku,price\nX2,5\n"))).toEqual({ rows: [{ rowNumber: 2, cells: cells({ sku: "X2", price: "5" }) }] });
    const noHeader = writeXlsx([{ name: "s", rows: [["X3", "نام", "", "اکسسوری ها", "10"]] }]);
    expect(readImportFile(noHeader)).toEqual({ rows: [{ rowNumber: 1, cells: cells({ sku: "X3", title_fa: "نام", category: "اکسسوری ها", price: "10" }) }] });
  });

  it("refuses unknown, missing and repeated columns, old Excel files and empty files", () => {
    expect(readImportFile(utf8("کد کالا,رنگ\nX,red"))).toEqual({ error: "unknown_column", detail: "رنگ" });
    expect(readImportFile(utf8("اسم محصول,قیمت\nX,1"))).toEqual({ error: "missing_column", detail: "کد کالا" });
    expect(readImportFile(utf8("کد کالا,کد\nX,Y"))).toEqual({ error: "duplicate_column", detail: "کد" });
    expect(readImportFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toEqual({ error: "old_or_locked" });
    expect(readImportFile(utf8("کد کالا\n\n"))).toEqual({ error: "empty" });
    expect(readImportFile(utf8(`کد کالا\n${"X\n".repeat(5001)}`))).toEqual({ error: "too_many_rows" });
  });

  it("keeps the CSV reader's guarantees", () => {
    expect(parseCsv('a,"b,c"\r\n1,"two\nlines"\n')).toEqual([
      ["a", "b,c"],
      ["1", "two\nlines"],
    ]);
    expect(parseCsv('a,"b')).toBeNull();
    expect(decodeCsv(new Uint8Array([0xd3, 0xe1, 0xc7, 0xe3]))).toBeNull();
    expect(readImportFile(new Uint8Array([0x73, 0x0a, 0xd3, 0xe1]))).toEqual({ error: "not_utf8" });
  });
});

describe("categories by name", () => {
  const match = (text: string) => lookups.category(text)?.id ?? null;
  it("matches the main categories however they are typed", () => {
    expect(match("لوازم مصرفی موتورسیکلت")).toBe(CONSUMABLES);
    expect(match("لوازم مصرفي موتور سيكلت")).toBe(CONSUMABLES); // Arabic yeh and kaf, extra space
    expect(match("لوازم‌مصرفی موتورسیکلت")).toBe(CONSUMABLES); // half-space
    expect(match("  لوازم بدنه موتورسیکلت ")).toBe(BODY);
    expect(match("اکسسوری‌ها")).toBe(ACCESSORIES);
    expect(match("اکسسوری")).toBe(ACCESSORIES);
    expect(match("اکسسوریها")).toBe(ACCESSORIES);
    expect(match("لوازم بدنه موتورسیکلط")).toBe(BODY); // one-letter typo
    expect(match("لوازم مصرفی")).toBe(CONSUMABLES); // the start of the name
    expect(match("Accessories")).toBe(ACCESSORIES);
    expect(match("لنت ترمز")).toBe(SUB); // any category by its exact name
  });

  it("matches nothing that is unknown or could mean two categories", () => {
    expect(match("لوازم")).toBeNull();
    expect(match("لوازم موتورسیکلت")).toBeNull();
    expect(match("کلاه کاسکت")).toBeNull();
    expect(match("")).toBeNull();
  });
});

describe("row checks", () => {
  it("reads the price in Toman with Persian digits and separators", () => {
    expect(parseTomanPrice("۱۲۰٬۰۰۰")).toBe(1_200_000n);
    expect(parseTomanPrice("120,000 تومان")).toBe(1_200_000n);
    expect(parseTomanPrice("٩٩٠٠")).toBe(99_000n);
    expect(parseTomanPrice("")).toBeNull();
    expect(parseTomanPrice("0")).toBeNull();
    expect(parseTomanPrice("دوازده")).toBe("invalid");
    expect(parseTomanPrice("-5")).toBe("invalid");
  });

  it("creates a product from the code alone and notes what is missing", () => {
    const checked = checkRow(cells({ sku: "NEW-1" }), lookups, new Set());
    expect(checked).toEqual({
      row: expect.objectContaining({ action: "create", sku: "NEW-1", titleFa: "", category: null, price: null, warnings: ["name_from_sku", "no_category", "no_price"] }),
    });
  });

  it("creates a full row and notes a category it cannot find", () => {
    const full = checkRow(cells({ sku: "NEW-2", title_fa: "آینه", title_en: "Mirror", category: "لوازم بدنه موتور سیکلت", price: "250000" }), lookups, new Set());
    expect(full).toEqual({ row: expect.objectContaining({ category: { id: BODY, name: "لوازم بدنه موتور سیکلت" }, price: 2_500_000n, warnings: [] }) });
    const unknown = checkRow(cells({ sku: "NEW-3", title_en: "Mirror", category: "نامعلوم" }), lookups, new Set());
    expect("row" in unknown && unknown.row.warnings).toEqual(["name_from_en", "category_not_found", "no_price"]);
  });

  it("updates an existing main product; empty cells keep its values", () => {
    const checked = checkRow(cells({ sku: "bp-100", category: "نامعلوم" }), lookups, new Set());
    expect(checked).toEqual({ row: expect.objectContaining({ action: "update", productId: PRODUCT, category: null, price: null, warnings: ["category_not_found_kept"] }) });
  });

  it("refuses an empty or repeated code, an option's code and a bad price", () => {
    expect(checkRow(cells({ title_fa: "x" }), lookups, new Set())).toEqual({ errors: ["sku_required"] });
    const seen = new Set<string>();
    checkRow(cells({ sku: "A-1" }), lookups, seen);
    expect(checkRow(cells({ sku: "a1" }), lookups, seen)).toEqual({ errors: ["duplicate_sku"] });
    expect(checkRow(cells({ sku: "BP100RED" }), lookups, new Set())).toEqual({ errors: ["sku_is_variant"] });
    expect(checkRow(cells({ sku: "P-1", price: "ارزان" }), lookups, new Set())).toEqual({ errors: ["invalid_price"] });
  });
});
