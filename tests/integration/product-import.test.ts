/**
 * Product import from Excel and CSV through the real services on PostgreSQL: the
 * dry run writes nothing, a confirmed import creates and updates products
 * as the confirming admin, a second run of the same file only updates, and
 * Store Staff are refused. Data is synthetic (TEST ...).
 */
import { afterAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { createCategory } from "@/modules/catalog/service/categories";
import {
  cancelProductImport,
  confirmProductImport,
  getProductImport,
  listProductImports,
  processProductImports,
  uploadProductImport,
} from "@/modules/catalog/service/product-import";
import { createProduct } from "@/modules/catalog/service/products";
import { AuthzError } from "@/modules/rbac/service/authorize";
import { actorFor, q } from "./admin-actors";
import { uid } from "./helpers";
import { writeXlsx } from "@/lib/xlsx";

afterAll(async () => {
  await prisma().$disconnect();
});

const csv = (lines: string[]) => ({ name: "products.csv", type: "text/csv", bytes: new TextEncoder().encode(`\uFEFF${lines.join("\r\n")}\r\n`) });
const xlsx = (rows: string[][]) => ({
  name: "کالاها.xlsx",
  type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  bytes: writeXlsx([{ name: "کالاها", rows: [HEADER_FA, ...rows] }]),
});
const HEADER_FA = ["کد کالا", "اسم محصول", "اسم انگلیسی محصول", "دسته بندی", "قیمت به تومان"];
const HEADER = "sku,title_fa,title_en,category,price";

async function catalog() {
  const ba = await actorFor("business_admin");
  const tag = uid();
  const name = `TEST لوازم مصرفی ${tag}`;
  const category = await createCategory(ba, { faName: name, faSlug: "", enName: `Import test ${tag}`, enSlug: `test-imp-${tag.toLowerCase()}`, parentId: "", isVehicleSystem: false, isActive: true, sortOrder: "0" });
  if (category.status !== "ok") throw new Error("fixtures");
  return { ba, name, categoryId: category.id };
}

async function job(id: string) {
  const [row] = await q<{ status: string; valid_rows: number; invalid_rows: number; applied_rows: number; dry_run_report: unknown }>(
    "SELECT status, valid_rows, invalid_rows, applied_rows, dry_run_report FROM data_import_jobs WHERE id = $1",
    [id],
  );
  return row!;
}

const productsBySku = (skus: string[]) =>
  q<{ sku: string; product_id: string; price: string; compare_at_price: string | null; status: string; primary_category_id: string | null; title: string }>(
    `SELECT v.sku, v.product_id, v.price::text, v.compare_at_price::text, p.status::text, p.primary_category_id, t.title
     FROM product_variants v JOIN products p ON p.id = v.product_id JOIN product_translations t ON t.product_id = p.id AND t.locale = 'fa'
     WHERE v.sku = ANY($1) ORDER BY v.sku`,
    [skus],
  );

describe("product import", () => {
  it("checks an Excel file without writing, then creates and updates as the confirming admin; a second run only updates", async () => {
    const { ba, name, categoryId } = await catalog();
    const tag = uid();
    const existing = await createProduct(ba, {
      faTitle: `TEST موجود ${tag}`, faSlug: "", faShort: "", enTitle: "", enSlug: "", enShort: "",
      primaryCategoryId: categoryId, categoryIds: [], warrantyMonths: "3", sku: `EX-${tag}`, price: "50000", compareAtPrice: "",
    });
    if (existing.status !== "ok") throw new Error(JSON.stringify(existing));

    // The category typed with Arabic letters and a half-space; prices in Toman with Persian digits.
    const typed = name.replace(/ی/g, "ي").replace("لوازم ", "لوازم\u200c");
    const file = xlsx([
      [`A-${tag}`, `TEST لنت جلو ${tag}`, `Front pads ${tag}`, typed, "۱۲۰٬۰۰۰"],
      [`B-${tag}`, "", "", "", ""],
      [`EX-${tag}`, "", "", "", "60000"],
      [`C-${tag}`, `TEST بی‌دسته ${tag}`, "", `nowhere ${tag}`, "1000"],
      [`A-${tag}`, "TEST تکراری", "", "", "1000"],
      [`D-${tag}`, "TEST", "", "", "ارزان"],
    ]);
    const uploaded = await uploadProductImport(ba, file);
    if (uploaded.status !== "ok") throw new Error(JSON.stringify(uploaded));

    await processProductImports(20_000);
    expect(await job(uploaded.id)).toMatchObject({ status: "validated", valid_rows: 4, invalid_rows: 2, dry_run_report: { create: 3, update: 1, invalid: 2 } });
    expect((await productsBySku([`A-${tag}`, `B-${tag}`, `C-${tag}`])).length).toBe(0);
    const report = await getProductImport(ba, uploaded.id);
    expect(report?.problems.map((p) => [p.rowNumber, p.errors])).toEqual([
      [6, ["duplicate_sku"]],
      [7, ["invalid_price"]],
    ]);
    expect(report?.pending.map((p) => [p.rowNumber, p.categoryName, p.price, p.errors])).toEqual([
      [2, name, 1_200_000n, []],
      [3, null, null, ["name_from_sku", "no_category", "no_price"]],
      [4, null, 600_000n, []],
      [5, null, 10_000n, ["category_not_found"]],
    ]);

    expect(await confirmProductImport(ba, uploaded.id)).toEqual({ status: "ok", id: uploaded.id });
    await processProductImports(30_000);
    expect(await job(uploaded.id)).toMatchObject({ status: "completed", applied_rows: 4 });

    const rows = await productsBySku([`A-${tag}`, `B-${tag}`, `C-${tag}`, `EX-${tag}`]);
    expect(rows).toEqual([
      expect.objectContaining({ sku: `A-${tag}`, price: "1200000", status: "draft", primary_category_id: categoryId, title: `TEST لنت جلو ${tag}` }),
      expect.objectContaining({ sku: `B-${tag}`, price: "0", status: "draft", primary_category_id: null, title: `B-${tag}` }),
      expect.objectContaining({ sku: `C-${tag}`, price: "10000", status: "draft", primary_category_id: null }),
      // Empty cells kept the existing product's name and category.
      expect.objectContaining({ sku: `EX-${tag}`, product_id: existing.id, price: "600000", primary_category_id: categoryId, title: `TEST موجود ${tag}` }),
    ]);
    const audits = await q<{ action: string; actor_user_id: string; user_agent: string }>(
      "SELECT action, actor_user_id, user_agent FROM audit_logs WHERE entity_id = $1 ORDER BY seq",
      [rows[0]!.product_id],
    );
    expect(audits.map((a) => a.action)).toContain("product.created");
    expect(audits.every((a) => a.actor_user_id === ba.userId && a.user_agent === "background job")).toBe(true);

    // The same file again: nothing new is created, the products are updated.
    const again = await uploadProductImport(ba, file);
    if (again.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    expect((await job(again.id)).dry_run_report).toEqual({ create: 0, update: 4, invalid: 2 });
    await confirmProductImport(ba, again.id);
    await processProductImports(30_000);
    expect(await job(again.id)).toMatchObject({ status: "completed", applied_rows: 4 });
    const [count] = await q<{ n: string }>("SELECT count(*) AS n FROM product_variants WHERE sku = ANY($1)", [[`A-${tag}`, `B-${tag}`, `C-${tag}`, `EX-${tag}`]]);
    expect(Number(count!.n)).toBe(4);
  });

  it("reports an unusable file and lets an import be cancelled", async () => {
    const { ba } = await catalog();
    const bad = await uploadProductImport(ba, csv(["title_fa,price", "Y,1"]));
    const latin = await uploadProductImport(ba, { name: "old.csv", type: "text/csv", bytes: new Uint8Array([0x73, 0x6b, 0x75, 0x0a, 0xd3, 0xe1]) });
    if (bad.status !== "ok" || latin.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    expect(await job(bad.id)).toMatchObject({ status: "failed", dry_run_report: { error: "missing_column", detail: "کد کالا" } });
    const [failedAudit] = await q<{ n: string }>("SELECT count(*) AS n FROM audit_logs WHERE entity_id = $1 AND action = 'import.failed'", [bad.id]);
    expect(Number(failedAudit!.n)).toBe(1);
    expect(await job(latin.id)).toMatchObject({ status: "failed", dry_run_report: { error: "not_utf8" } });
    expect(await confirmProductImport(ba, bad.id)).toEqual({ status: "not_allowed" });

    const ok = await uploadProductImport(ba, csv([HEADER, ",TEST,,,1000"]));
    if (ok.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    // Nothing valid: there is nothing to confirm, only to cancel.
    expect(await confirmProductImport(ba, ok.id)).toEqual({ status: "not_allowed" });
    expect(await cancelProductImport(ba, ok.id)).toEqual({ status: "ok", id: ok.id });
    expect((await job(ok.id)).status).toBe("cancelled");

    expect(await uploadProductImport(ba, { name: "x.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes: new Uint8Array([1]) })).toEqual({ status: "invalid", field: "not_spreadsheet" });
    expect(await uploadProductImport(ba, { name: "x.xls", type: "application/vnd.ms-excel", bytes: new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]) })).toEqual({ status: "invalid", field: "not_spreadsheet" });
    expect(await uploadProductImport(ba, { name: "big.csv", type: "text/csv", bytes: new Uint8Array(5 * 1024 * 1024 + 1) })).toEqual({ status: "invalid", field: "file_too_large" });
  });

  it("stops an import whose confirming admin lost the permission", async () => {
    const { ba, name } = await catalog();
    const uploaded = await uploadProductImport(ba, csv([HEADER, `L-${uid()},TEST,,${name},1000`]));
    if (uploaded.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    await confirmProductImport(ba, uploaded.id);
    await q("UPDATE users SET status = 'disabled' WHERE id = $1", [ba.userId]);
    await processProductImports(20_000);
    expect(await job(uploaded.id)).toMatchObject({ status: "failed", dry_run_report: { error: "confirmer_not_allowed" } });
  });

  it("lets only the uploader confirm, stops a cancelled import, and stops when the confirmer loses their role", async () => {
    const { ba, name } = await catalog();
    const other = await actorFor("business_admin");
    const lines = (n: number) => [HEADER, ...Array.from({ length: n }, () => `R-${uid()},TEST,,${name},1000`)];
    const first = await uploadProductImport(ba, csv(lines(3)));
    if (first.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    expect(await confirmProductImport(other, first.id)).toEqual({ status: "not_allowed" });
    expect((await getProductImport(other, first.id))?.canConfirm).toBe(false);
    expect((await getProductImport(ba, first.id))?.canConfirm).toBe(true);
    expect(await confirmProductImport(ba, first.id)).toEqual({ status: "ok", id: first.id });
    // Cancelled while waiting to run: nothing is applied.
    expect(await cancelProductImport(other, first.id)).toEqual({ status: "ok", id: first.id });
    await processProductImports(20_000);
    expect(await job(first.id)).toMatchObject({ status: "cancelled", applied_rows: 0 });
    const [applied] = await q<{ n: string }>("SELECT count(*) AS n FROM data_import_rows WHERE job_id = $1 AND status <> 'valid'", [first.id]);
    expect(Number(applied!.n)).toBe(0);

    const second = await uploadProductImport(ba, csv(lines(1)));
    if (second.status !== "ok") throw new Error("upload");
    await processProductImports(20_000);
    await confirmProductImport(ba, second.id);
    await q("DELETE FROM user_roles WHERE user_id = $1", [ba.userId]);
    await processProductImports(20_000);
    expect(await job(second.id)).toMatchObject({ status: "failed", dry_run_report: { error: "confirmer_not_allowed" } });
  });

  it("limits unfinished imports per admin and cleans file names", async () => {
    const { ba } = await catalog();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await uploadProductImport(ba, { ...csv([HEADER]), name: `a\u202Evsc.csv` });
      if (r.status !== "ok") throw new Error(JSON.stringify(r));
      ids.push(r.id);
    }
    expect(await uploadProductImport(ba, csv([HEADER]))).toEqual({ status: "invalid", field: "too_many_open" });
    const [named] = await q<{ original_name: string }>("SELECT original_name FROM data_import_jobs WHERE id = $1", [ids[0]]);
    expect(named!.original_name).toBe("avsc.csv");
    for (const id of ids) await cancelProductImport(ba, id);
    expect((await uploadProductImport(ba, csv([HEADER]))).status).toBe("ok");
  });

  it("refuses Store Staff and customers", async () => {
    const staff = await actorFor("store_staff");
    await expect(uploadProductImport(staff, csv([HEADER]))).rejects.toBeInstanceOf(AuthzError);
    await expect(listProductImports(staff)).rejects.toBeInstanceOf(AuthzError);
    await expect(getProductImport(staff, "0190a1a2-0000-7000-8000-000000000001")).rejects.toBeInstanceOf(AuthzError);
    await expect(confirmProductImport(staff, "0190a1a2-0000-7000-8000-000000000001")).rejects.toBeInstanceOf(AuthzError);
    await expect(cancelProductImport(staff, "0190a1a2-0000-7000-8000-000000000001")).rejects.toBeInstanceOf(AuthzError);
    const customer = { ...(await actorFor("business_admin")), kind: "customer" as const };
    await expect(uploadProductImport(customer, csv([HEADER]))).rejects.toBeInstanceOf(AuthzError);
  });
});
