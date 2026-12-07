import "server-only";
import { db, transaction } from "@/lib/db";
import { slugify } from "@/lib/i18n/names";
import { logger } from "@/lib/logger";
import { toMoneyInput } from "@/lib/money";
import { looksLikeXlsx } from "@/lib/xlsx";
import { recordAudit } from "@/modules/audit/service/audit";
import { backgroundAdminActor } from "@/modules/identity/service/admin-auth";
import { readPrivateFile, storePrivateFile } from "@/modules/media/service/private-files";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError, MfaRequiredError } from "@/modules/rbac/service/authorize";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { categoryMatcher, checkRow, IMPORT_FORMAT, IMPORT_LIMITS, readImportFile, type ImportCells, type ImportLookups } from "../domain/product-import";
import { skuSchema } from "../domain/catalog-input";
import { getProductDetail } from "../repo/catalog-repo";
import {
  cancelJobRow,
  claimJobToValidate,
  confirmJobRow,
  failJob,
  finishJobRow,
  getImportJob,
  importRowsWithStatus,
  insertImportJob,
  listImportJobs,
  jobStatus,
  nextJobToApply,
  categoryLabels,
  openJobCount,
  saveValidation,
  setRowResult,
  variantsBySku,
  withJobLock,
  type CheckedImportRow,
} from "../repo/import-repo";
import { IS_UUID } from "./catalog-access";
import { changePrice, createProduct, updateProduct, type ProductResult } from "./products";

/**
 * Product import from an Excel (.xlsx) or CSV file (import.run, Business and
 * Super Admin). The file format is described in ../domain/product-import.ts.
 *
 * 1. Upload: the file is kept as a private file and a job is created. Nothing
 *    is read during the request.
 * 2. Check (background job): every row is checked against the catalog and
 *    the dry-run report lists what would be created, updated or refused.
 *    Nothing in the catalog changes.
 * 3. Confirm: the admin confirms the report; the background job then applies
 *    the valid rows in order through the ordinary product services, acting as
 *    the admin who confirmed (with their permissions at that moment), so
 *    every change is authorized and audited like one made by hand.
 *
 * A row's outcome is recorded once it is applied, so a run that stops
 * half-way carries on where it left off.
 */

export type ImportResult = { status: "ok"; id: string } | { status: "invalid"; field: string } | { status: "not_found" } | { status: "not_allowed" };

async function allow(actor: Actor): Promise<string> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("import.run", "not_admin");
  await authorize(actor, "import.run");
  return actor.userId;
}

/** At most this many unfinished imports per admin, so uploads can't pile up. */
const MAX_OPEN_JOBS = 5;
// Control and format characters (bidi overrides...) that could disguise a file name.
const cleanName = (name: string) => name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 200) || "file";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_TYPES = new Set(["text/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream", ""]);
const XLSX_TYPES = new Set([XLSX_MIME, "application/octet-stream", "application/zip", ""]);

/** The stored type of an upload, from its name, browser type and first bytes; null when it is neither. */
function spreadsheetType(file: { name: string; type: string; bytes: Uint8Array }): typeof XLSX_MIME | "text/csv" | null {
  if (/\.xlsx$/i.test(file.name) && XLSX_TYPES.has(file.type) && looksLikeXlsx(file.bytes)) return XLSX_MIME;
  if (/\.csv$/i.test(file.name) && CSV_TYPES.has(file.type) && !looksLikeXlsx(file.bytes)) return "text/csv";
  return null;
}

export async function uploadProductImport(actor: Actor, file: { name: string; type: string; bytes: Uint8Array }, now = new Date()): Promise<ImportResult> {
  const userId = await allow(actor);
  if (file.bytes.length === 0) return { status: "invalid", field: "file_missing" };
  if (file.bytes.length > IMPORT_LIMITS.bytes) return { status: "invalid", field: "file_too_large" };
  const mimeType = spreadsheetType(file);
  if (!mimeType) return { status: "invalid", field: "not_spreadsheet" };
  if ((await openJobCount(db(), userId)) >= MAX_OPEN_JOBS) return { status: "invalid", field: "too_many_open" };
  const name = cleanName(file.name);
  const fileMediaId = await storePrivateFile({ userId, name, mimeType, bytes: file.bytes }, now);
  const id = await transaction(async (tx) => {
    const id = await insertImportJob(tx, { fileMediaId, originalName: name, createdById: userId });
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "import.uploaded", entityType: "data_import_job", entityId: id, after: { type: "products", name, bytes: file.bytes.length } });
    return id;
  });
  return { status: "ok", id };
}

/** Recent imports, and the names of the main categories (shown next to the category column's help). */
export async function listProductImports(actor: Actor, locale: "fa" | "en" = "fa") {
  await allow(actor);
  const [jobs, categories] = await Promise.all([listImportJobs(db()), categoryLabels(db())]);
  const mainCategories = categories
    .filter((c) => c.parentId === null)
    .map((c) => (c.translations.find((t) => t.locale === locale) ?? c.translations.find((t) => t.locale === "fa"))?.name ?? "")
    .filter((name) => name !== "");
  return { jobs, mainCategories };
}

/** A job with the rows a person needs to look at: refused rows, then rows that failed when applied. */
export async function getProductImport(actor: Actor, id: string) {
  await allow(actor);
  if (!IS_UUID.test(id)) return null;
  const job = await getImportJob(db(), id);
  if (!job) return null;
  const [problems, done, waiting] = await Promise.all([
    importRowsWithStatus(db(), id, ["invalid", "failed"], 500),
    importRowsWithStatus(db(), id, ["created", "updated"], 200),
    job.status === "validated" ? importRowsWithStatus(db(), id, ["valid"], 500) : Promise.resolve([]),
  ]);
  const view = (r: (typeof problems)[number]) => {
    const data = (r.data ?? {}) as Partial<StoredRow>;
    return {
      rowNumber: r.rowNumber,
      status: r.status,
      sku: String(data.sku ?? ""),
      title: String(data.title_fa || data.title_en || ""),
      action: data.action ?? null,
      categoryName: data.preview?.categoryName ?? null,
      price: data.preview?.price ? BigInt(data.preview.price) : null,
      errors: Array.isArray(r.errors) ? (r.errors as string[]) : [],
      productId: r.entityId,
    };
  };
  // Only the admin who uploaded the file confirms it (see confirmJobRow).
  return { job, canConfirm: job.createdById === actor.userId, problems: problems.map(view), applied: done.map(view), pending: waiting.map(view) };
}

export async function confirmProductImport(actor: Actor, id: string, now = new Date()): Promise<ImportResult> {
  const userId = await allow(actor);
  if (!IS_UUID.test(id)) return { status: "not_found" };
  const ok = await transaction(async (tx) => {
    if (!(await confirmJobRow(tx, id, userId, now))) return false;
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "import.confirmed", entityType: "data_import_job", entityId: id });
    return true;
  });
  return ok ? { status: "ok", id } : { status: "not_allowed" };
}

export async function cancelProductImport(actor: Actor, id: string, now = new Date()): Promise<ImportResult> {
  const userId = await allow(actor);
  if (!IS_UUID.test(id)) return { status: "not_found" };
  const ok = await transaction(async (tx) => {
    if (!(await cancelJobRow(tx, id, now))) return false;
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "import.cancelled", entityType: "data_import_job", entityId: id });
    return true;
  });
  return ok ? { status: "ok", id } : { status: "not_allowed" };
}

// ---------------------------------------------------------------------------
// Background processing
// ---------------------------------------------------------------------------

/** A checked row as stored with the job: the file's cells, plus what the report shows. */
type StoredRow = ImportCells & { v: number; action: "create" | "update"; preview: { categoryName: string | null; price: string | null } };

async function lookups(skus: readonly string[]): Promise<ImportLookups> {
  const [categories, variants] = await Promise.all([categoryLabels(db()), variantsBySku(db(), skus)]);
  return {
    category: categoryMatcher(
      categories.map((c) => ({
        id: c.id,
        name: c.translations.find((t) => t.locale === "fa")?.name ?? c.translations[0]?.name ?? "",
        labels: c.translations.flatMap((t) => [t.name, t.slug]),
        isRoot: c.parentId === null,
      })),
    ),
    existingSku: new Map(variants.map((v) => [v.skuNormalized, { productId: v.productId, isDefault: v.isDefault }])),
  };
}

/** SKUs of the rows in lookup form (rows with an unusable SKU are left out; checkRow refuses them). */
const skuKeys = (rows: readonly { cells: ImportCells }[]) =>
  rows.flatMap((r) => {
    const sku = skuSchema.safeParse(r.cells.sku);
    return sku.success ? [sku.data.skuNormalized] : [];
  });

const SYSTEM_META = { ipAddress: null, userAgent: "background job", requestId: null };

/** Marks a job failed and records why in the audit log. */
async function fail(jobId: string, from: "validating" | "applying", report: { error: string; detail?: string | null }, now: Date): Promise<void> {
  if (await failJob(db(), jobId, from, report, now)) {
    await recordAudit(db(), { ...SYSTEM_META, requestId: `import-${jobId}` }, { actorUserId: null, action: "import.failed", entityType: "data_import_job", entityId: jobId, after: report });
  }
}

/** Checks one uploaded file and writes the dry-run report. */
async function validateJob(job: { id: string; fileMediaId: string }, now: Date): Promise<void> {
  const bytes = await readPrivateFile(job.fileMediaId);
  if (!bytes) return fail(job.id, "validating", { error: "file_missing" }, now);
  const file = readImportFile(bytes);
  if ("error" in file) return fail(job.id, "validating", { error: file.error, detail: file.detail ?? null }, now);
  const look = await lookups([...new Set(skuKeys(file.rows))]);
  const seen = new Set<string>();
  const report = { create: 0, update: 0, invalid: 0 };
  const rows: CheckedImportRow[] = file.rows.map(({ rowNumber, cells }) => {
    const checked = checkRow(cells, look, seen);
    if ("errors" in checked) {
      report.invalid++;
      return { rowNumber, status: "invalid", data: cells, errors: checked.errors };
    }
    const row = checked.row;
    report[row.action]++;
    const data: StoredRow = { ...cells, v: IMPORT_FORMAT, action: row.action, preview: { categoryName: row.category?.name ?? null, price: row.price?.toString() ?? null } };
    return { rowNumber, status: "valid", data, errors: row.warnings.length > 0 ? row.warnings : null };
  });
  await transaction((tx) => saveValidation(tx, job.id, rows, report));
}

function failure(result: ProductResult | { status: string; field?: string }): string {
  return "field" in result && result.field ? result.field : result.status;
}

/**
 * Applies one checked row through the product services. The row is checked
 * again first: the catalog may have changed since the dry run. Empty cells
 * leave a new product's value empty and an existing product's value as it is.
 */
async function applyRow(actor: Actor, data: StoredRow, look: ImportLookups): Promise<{ status: "created" | "updated" | "failed"; entityId: string | null; errors: string[] | null }> {
  // Rows checked before the five-column format (their price was in another unit): upload the file again.
  if (data.v !== IMPORT_FORMAT) return { status: "failed", entityId: null, errors: ["old_format"] };
  const cells: ImportCells = { sku: data.sku, title_fa: data.title_fa, title_en: data.title_en, category: data.category, price: data.price };
  const checked = checkRow(cells, look, new Set());
  if ("errors" in checked) return { status: "failed", entityId: null, errors: checked.errors };
  const row = checked.row;
  const notes: string[] = [...row.warnings];
  const unit = await getDisplayUnit();
  let productId: string;

  if (row.action === "create") {
    const faTitle = row.titleFa || row.titleEn || row.sku;
    const input = {
      faTitle,
      faSlug: "",
      faShort: "",
      enTitle: row.titleEn,
      enSlug: "",
      enShort: "",
      primaryCategoryId: row.category?.id ?? "",
      categoryIds: [] as string[],
      warrantyMonths: "",
      sku: row.sku,
      price: row.price !== null ? toMoneyInput(row.price, unit) : "",
      compareAtPrice: "",
    };
    let created = await createProduct(actor, input, { allowNoCategory: true });
    if ((created.status === "taken" && created.field === "slug") || (created.status === "invalid" && created.field === "invalid_slug")) {
      // Two products with the same name (or a name with no letters for an address): the code tells them apart.
      const suffix = slugify(row.sku);
      const slug = (title: string) => [slugify(title).slice(0, 120), suffix].filter((p) => p !== "").join("-");
      created = await createProduct(actor, { ...input, faSlug: slug(faTitle), enSlug: row.titleEn ? slug(row.titleEn) : "" }, { allowNoCategory: true });
    }
    if (created.status !== "ok") return { status: "failed", entityId: null, errors: [failure(created)] };
    if (created.priceStatus === "proposed") notes.push("price_proposed");
    productId = created.id;
  } else {
    productId = row.productId!;
    const current = await getProductDetail(db(), productId);
    if (!current) return { status: "failed", entityId: null, errors: ["not_found"] };
    const fa = current.translations.find((t) => t.locale === "fa");
    const en = current.translations.find((t) => t.locale === "en");
    const enTitle = row.titleEn || en?.title || "";
    const updated = await updateProduct(
      actor,
      productId,
      {
        faTitle: row.titleFa || fa?.title || row.sku,
        faSlug: fa?.slug ?? "",
        faShort: fa?.shortDescription ?? "",
        enTitle,
        enSlug: en?.slug ?? "",
        enShort: enTitle ? (en?.shortDescription ?? "") : "",
        // A category from the file becomes the main one; without one the product keeps its own.
        primaryCategoryId: row.category?.id ?? current.primaryCategoryId ?? "",
        categoryIds: current.categories.map((c) => c.categoryId),
        warrantyMonths: current.warrantyMonths?.toString() ?? "",
      },
      { allowNoCategory: true },
    );
    if (updated.status !== "ok") return { status: "failed", entityId: productId, errors: [failure(updated)] };
    const main = current.variants.find((v) => v.isDefault);
    if (row.price !== null && main) {
      // The struck-through "before" price stays while it is still higher than the new price.
      const compareAt = main.compareAtPrice !== null && main.compareAtPrice > row.price ? toMoneyInput(main.compareAtPrice, unit) : "";
      const price = await changePrice(actor, main.id, { price: toMoneyInput(row.price, unit), compareAtPrice: compareAt });
      if (price.status === "proposed") notes.push("price_proposed");
      else if (price.status === "pending_exists") notes.push("price_pending");
      else if (price.status !== "applied" && price.status !== "unchanged") notes.push(failure(price));
    }
  }
  return { status: row.action === "create" ? "created" : "updated", entityId: productId, errors: notes.length > 0 ? [...new Set(notes)] : null };
}

const BATCH = 100;

/** Applies a confirmed job's rows until the deadline; the next run carries on. */
async function applyJob(job: { id: string; confirmedById: string | null }, deadline: number, now: () => Date): Promise<number> {
  const requestId = `import-${job.id}`;
  const actor = job.confirmedById ? await backgroundAdminActor(job.confirmedById, requestId, now()) : null;
  // The confirming admin must still be able to import and to create or edit
  // products; otherwise the whole job stops instead of refusing every row.
  const allowed = actor !== null && actor.permissions.has("import.run") && (actor.permissions.has("product.create") || actor.permissions.has("product.update"));
  if (!allowed) {
    await fail(job.id, "applying", { error: "confirmer_not_allowed" }, now());
    return 0;
  }
  let applied = 0;
  while (Date.now() < deadline) {
    // Cancelled while running: stop before the next batch.
    if ((await jobStatus(db(), job.id)) !== "applying") return applied;
    const rows = await importRowsWithStatus(db(), job.id, ["valid"], BATCH);
    if (rows.length === 0) {
      const result = await finishJobRow(db(), job.id, now());
      if (result) await recordAudit(db(), actor.meta, { actorUserId: actor.userId, action: "import.completed", entityType: "data_import_job", entityId: job.id, after: result });
      return applied;
    }
    const cellsOf = rows.map((r) => ({ id: r.id, data: r.data as unknown as StoredRow, cells: r.data as unknown as ImportCells }));
    const look = await lookups([...new Set(skuKeys(cellsOf))]);
    for (const row of cellsOf) {
      if (Date.now() >= deadline) break;
      let result: Awaited<ReturnType<typeof applyRow>>;
      try {
        result = await applyRow(actor, row.data, look);
      } catch (error) {
        if (error instanceof AuthzError || error instanceof MfaRequiredError) {
          // The confirming admin lost a permission the row needs; the row is
          // refused, the rest carry on (they may need other permissions).
          result = { status: "failed", entityId: null, errors: ["forbidden"] };
        } else {
          logger.error("import row failed", { job: job.id, error: String(error) });
          result = { status: "failed", entityId: null, errors: ["unexpected"] };
        }
      }
      await setRowResult(db(), row.id, result);
      if (result.status !== "failed") applied++;
      // An SKU created by this row is now in the catalog; later rows see it.
      if (result.status === "created" && result.entityId) {
        const key = skuKeys([row])[0]!;
        (look.existingSku as Map<string, { productId: string; isDefault: boolean }>).set(key, { productId: result.entityId, isDefault: true });
      }
    }
  }
  return applied;
}

/**
 * The background job ("imports-process"): checks uploaded files, then
 * applies confirmed ones, for at most `budgetMs`. The queue runs one at a
 * time, and each job is applied under an advisory lock, so a row is never
 * applied by two runs together even if the queue gives up on a run that hangs.
 */
export async function processProductImports(budgetMs = 50_000, now: () => Date = () => new Date()): Promise<{ validated: number; applied: number }> {
  const deadline = Date.now() + budgetMs;
  let validated = 0;
  let applied = 0;
  while (Date.now() < deadline) {
    const job = await claimJobToValidate(db(), now());
    if (!job) break;
    try {
      await validateJob(job, now());
    } catch (error) {
      logger.error("import check failed", { job: job.id, error: String(error) });
      await fail(job.id, "validating", { error: "unexpected" }, now());
    }
    validated++;
  }
  while (Date.now() < deadline) {
    const job = await nextJobToApply(db());
    if (!job) break;
    const done = await withJobLock(db(), job.id, () => applyJob(job, deadline, now), budgetMs + 10 * 60_000);
    // Another run still holds this job: leave it to that run.
    if (done === null) break;
    applied += done;
  }
  return { validated, applied };
}
