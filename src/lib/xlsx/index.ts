/**
 * Minimal Excel (.xlsx) reading and writing, enough for product import
 * files: the text and numbers of one worksheet, and a plain workbook with
 * text cells for the downloadable template.
 *
 * Why not a package: the maintained readers either pull in a large set of
 * dependencies (ExcelJS) or are no longer published to npm with fixes
 * (SheetJS). An .xlsx file is a ZIP of XML parts; Node's own zlib inflates
 * it, so this module adds no dependency and keeps hard limits on what an
 * uploaded file may expand to (a "zip bomb" is refused, not unpacked).
 *
 * Reading never evaluates anything: formulas are not run, only the value
 * Excel saved with them is read. Dates come out as Excel's day numbers.
 */
import { crc32, inflateRawSync } from "node:zlib";

export type XlsxError = "not_xlsx" | "encrypted" | "too_large" | "no_sheet";

export interface XlsxReadLimits {
  /** Largest size one part of the file may expand to, in bytes. */
  partBytes: number;
  /** Largest size all parts read may expand to together, in bytes. */
  totalBytes: number;
  /** Rows after which reading stops (the caller reports "too many rows"). */
  maxRows: number;
  /** Columns after which a row is cut (A = 1). */
  maxColumns: number;
  /** Characters kept of each cell (the rest is dropped). */
  maxCellChars: number;
}

const DEFAULT_LIMITS: XlsxReadLimits = { partBytes: 32 * 1024 * 1024, totalBytes: 64 * 1024 * 1024, maxRows: 100_000, maxColumns: 200, maxCellChars: 32_767 };

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------

interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  size: number;
  offset: number;
}

class ZipError extends Error {
  readonly code: XlsxError;
  constructor(code: XlsxError) {
    super(code);
    this.code = code;
  }
}

function zipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record is in the last 22 + 65535 bytes.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new ZipError("not_xlsx");
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new ZipError("not_xlsx"); // ZIP64: never needed for an import file
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ZipError("not_xlsx");
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)).replace(/\\/g, "/").replace(/^\//, "");
    entries.set(name, { name, method, flags, compressedSize, size, offset });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readEntry(bytes: Uint8Array, entry: ZipEntry, maxBytes: number): Uint8Array {
  if (entry.flags & 0x1) throw new ZipError("encrypted");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new ZipError("not_xlsx");
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new ZipError("not_xlsx");
  const data = bytes.subarray(start, end);
  if (entry.method === 0) {
    if (data.length > maxBytes) throw new ZipError("too_large");
    return data;
  }
  if (entry.method !== 8) throw new ZipError("not_xlsx");
  try {
    // maxOutputLength stops inflating as soon as the limit is passed.
    return new Uint8Array(inflateRawSync(data, { maxOutputLength: maxBytes }));
  } catch (error) {
    if (error instanceof RangeError || (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new ZipError("too_large");
    throw new ZipError("not_xlsx");
  }
}

// ---------------------------------------------------------------------------
// XML (the small subset spreadsheet parts use)
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** XML entities and Excel's _xHHHH_ escapes to text. */
export function decodeXmlText(text: string): string {
  return text
    .replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
      if (e[0] !== "#") return ENTITIES[e]!;
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/_x([0-9a-fA-F]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** Longest attribute text of one element; spreadsheet tags have short ones, so longer means a broken or hostile file. */
const MAX_ATTRS = 4096;

/**
 * Elements named `name` (any namespace prefix): their attribute text and
 * inner XML. Not for elements nested in themselves. Linear in the input:
 * the patterns have no unbounded part that can be retried, the end of an
 * opening tag is found with indexOf, and an element left open ends the scan.
 */
function elements(xml: string, name: string): { attrs: string; inner: string }[] {
  const open = new RegExp(`<(?:[A-Za-z_][\\w.-]{0,64}:)?${name}(?=[\\s/>])`, "g");
  const close = new RegExp(`</(?:[A-Za-z_][\\w.-]{0,64}:)?${name}\\s{0,64}>`, "g");
  const found: { attrs: string; inner: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = open.exec(xml)) !== null) {
    const tagEnd = xml.indexOf(">", open.lastIndex);
    if (tagEnd === -1) break;
    if (tagEnd - open.lastIndex > MAX_ATTRS) throw new ZipError("not_xlsx");
    const attrs = xml.slice(open.lastIndex, tagEnd);
    if (attrs.endsWith("/")) {
      found.push({ attrs: attrs.slice(0, -1), inner: "" });
      open.lastIndex = tagEnd + 1;
      continue;
    }
    close.lastIndex = tagEnd + 1;
    const end = close.exec(xml);
    if (!end) break;
    found.push({ attrs, inner: xml.slice(tagEnd + 1, end.index) });
    open.lastIndex = close.lastIndex;
  }
  return found;
}

function attr(attrs: string, name: string): string | null {
  // attrs is at most MAX_ATTRS long (see elements), so this stays cheap.
  const match = new RegExp(`(?:^|\\s)(?:[A-Za-z_][\\w.-]{0,64}:)?${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(attrs);
  return match ? decodeXmlText(match[2] ?? match[3] ?? "") : null;
}

/** The text of a shared or inline string: every <t> run, without phonetic hints (<rPh>). */
function stringText(xml: string): string {
  if (!xml.includes("rPh")) return elements(xml, "t").map((t) => decodeXmlText(t.inner)).join("");
  // Keep only what lies outside <rPh>...</rPh>, in one pass; a hint left open drops the rest.
  const open = /<(?:[A-Za-z_][\w.-]{0,64}:)?rPh(?=[\s/>])/g;
  const close = /<\/(?:[A-Za-z_][\w.-]{0,64}:)?rPh\s{0,64}>/g;
  const kept: string[] = [];
  let from = 0;
  let match: RegExpExecArray | null;
  open.lastIndex = 0;
  while ((match = open.exec(xml)) !== null) {
    kept.push(xml.slice(from, match.index));
    close.lastIndex = open.lastIndex;
    const end = close.exec(xml);
    from = end ? close.lastIndex : xml.length;
    if (!end) break;
    open.lastIndex = from;
  }
  if (from < xml.length) kept.push(xml.slice(from));
  return elements(kept.join(""), "t")
    .map((t) => decodeXmlText(t.inner))
    .join("");
}

/** Column letters of a cell reference ("BC12") to a 0-based index. */
function columnIndex(ref: string): number | null {
  const letters = /^([A-Za-z]{1,3})\d*$/.exec(ref)?.[1];
  if (!letters) return null;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** A number as Excel saved it, as plain text: whole numbers without ".0" or exponents, float noise rounded away. */
function numberText(raw: string): string {
  const text = raw.trim();
  if (/^-?\d+$/.test(text)) return text.replace(/^(-?)0+(?=\d)/, "$1");
  const n = Number(text);
  if (!Number.isFinite(n)) return text;
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) < 1e-6 && Number.isSafeInteger(rounded)) return String(rounded);
  return String(Number(n.toPrecision(15)));
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** Whether the bytes look like a ZIP file (an .xlsx), not text. */
export function looksLikeXlsx(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * The first worksheet's cells as rows of text. Row and column positions
 * follow the sheet (an empty row is an empty array), so table[i] is
 * spreadsheet row i + 1. Trailing empty cells are left out.
 */
export function readXlsx(bytes: Uint8Array, limits: Partial<XlsxReadLimits> = {}): { rows: string[][]; truncated: boolean } | { error: XlsxError } {
  const max = { ...DEFAULT_LIMITS, ...limits };
  try {
    if (!looksLikeXlsx(bytes)) return { error: "not_xlsx" };
    const entries = zipEntries(bytes);
    let budget = max.totalBytes;
    const part = (name: string): string | null => {
      const entry = entries.get(name);
      if (!entry) return null;
      const data = readEntry(bytes, entry, Math.min(max.partBytes, budget));
      budget -= data.length;
      return new TextDecoder().decode(data);
    };
    if (entries.has("EncryptedPackage") || entries.has("EncryptionInfo")) return { error: "encrypted" };

    const sheetPath = firstSheetPath(part("xl/workbook.xml"), part("xl/_rels/workbook.xml.rels"));
    const sheetXml = sheetPath ? part(sheetPath) : null;
    if (sheetXml === null) return { error: entries.has("xl/workbook.xml") ? "no_sheet" : "not_xlsx" };
    const sharedXml = part("xl/sharedStrings.xml");
    const shared = sharedXml ? elements(sharedXml, "si").map((si) => stringText(si.inner)) : [];

    const rows: string[][] = [];
    let truncated = false;
    for (const row of elements(sheetXml, "row")) {
      const r = Number(attr(row.attrs, "r"));
      const index = Number.isInteger(r) && r > 0 ? r - 1 : rows.length;
      if (index < rows.length) continue; // rows out of order: keep the first
      if (index >= max.maxRows) {
        truncated = true;
        break;
      }
      while (rows.length < index) rows.push([]);
      const cells: string[] = [];
      for (const cell of elements(row.inner, "c")) {
        const ref = attr(cell.attrs, "r");
        const col = ref ? columnIndex(ref) : cells.length;
        if (col === null || col >= max.maxColumns) continue;
        const type = attr(cell.attrs, "t") ?? "n";
        const v = elements(cell.inner, "v")[0];
        let value = "";
        if (type === "s") value = shared[Number(v?.inner ?? -1)] ?? "";
        else if (type === "inlineStr") value = stringText(elements(cell.inner, "is")[0]?.inner ?? "");
        else if (type === "str") value = decodeXmlText(v?.inner ?? "");
        else if (type === "b") value = v?.inner.trim() === "1" ? "TRUE" : v ? "FALSE" : "";
        else if (type === "e") value = "";
        else value = v ? numberText(decodeXmlText(v.inner)) : "";
        while (cells.length < col) cells.push("");
        cells[col] = value.slice(0, max.maxCellChars);
      }
      while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
      rows.push(cells);
    }
    return { rows, truncated };
  } catch (error) {
    if (error instanceof ZipError) return { error: error.code };
    return { error: "not_xlsx" };
  }
}

function firstSheetPath(workbook: string | null, rels: string | null): string | null {
  if (workbook && rels) {
    const sheet = elements(workbook, "sheet")[0];
    const id = sheet ? attr(sheet.attrs, "id") : null;
    const rel = id ? elements(rels, "Relationship").find((r) => attr(r.attrs, "Id") === id) : undefined;
    const target = rel ? attr(rel.attrs, "Target") : null;
    if (target) {
      // Relative to xl/, or absolute from the package root.
      const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      return path.split("/").reduce<string[]>((parts, p) => (p === ".." ? parts.slice(0, -1) : p === "." ? parts : [...parts, p]), []).join("/");
    }
  }
  return "xl/worksheets/sheet1.xml";
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

export interface XlsxSheet {
  name: string;
  rows: string[][];
  /** Column widths in characters, by column. */
  widths?: number[];
  /** Right-to-left sheet (Persian). */
  rtl?: boolean;
  /** The first row is a bold header that stays in view when scrolling. */
  header?: boolean;
}

const escapeXml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function sheetXml(sheet: XlsxSheet): string {
  const view = `<sheetViews><sheetView workbookViewId="0"${sheet.rtl ? ' rightToLeft="1"' : ""}>${
    sheet.header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""
  }</sheetView></sheetViews>`;
  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const rows = sheet.rows
    .map((row, r) => {
      const style = sheet.header && r === 0 ? ' s="1"' : "";
      const cells = row
        .map((value, c) => (value === "" ? "" : `<c r="${columnName(c)}${r + 1}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`))
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${view}${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** A workbook with text cells only (stored, not compressed: template files are tiny). */
export function writeXlsx(sheets: readonly XlsxSheet[]): Uint8Array {
  const sheetNames = sheets.map((s, i) => escapeXml(s.name.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || `Sheet${i + 1}`));
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetNames
        .map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  return zipStore(files.map(([name, text]) => ({ name, data: new TextEncoder().encode(text) })));
}

function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, file.data.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, file.data);
    centrals.push(central);
    offset += local.length + file.data.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
