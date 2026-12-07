import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { hashPassword } from "../src/lib/security/password";
import { totp } from "../src/lib/security/totp";
import { writeXlsx } from "../src/lib/xlsx";

/**
 * Product import end to end: a Business Admin uploads an Excel file, reads the check
 * report, confirms, and the products appear in the catalog. The background
 * job runs inside the app server. Data is synthetic and marked TEST.
 */
const PASSWORD = "e2e test password 123";

async function sql<T extends pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(text, params)).rows;
  } finally {
    await client.end();
  }
}

async function signInBusinessAdmin(page: Page) {
  const username = `test-e2e-${randomUUID().slice(0, 8)}`;
  const [user] = await sql<{ id: string }>("INSERT INTO users (username, name) VALUES ($1, 'E2E Import') RETURNING id", [username]);
  await sql("INSERT INTO auth_accounts (user_id, provider_id, account_id, password_hash) VALUES ($1::uuid, 'credential', $2, $3)", [user!.id, user!.id, await hashPassword(PASSWORD)]);
  await sql("INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = 'business_admin'", [user!.id]);
  await page.goto("/en/admin/login");
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByTestId("admin-login-submit").click();
  await expect(page).toHaveURL(/\/en\/admin\/mfa\/setup$/);
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code from the app").fill(totp(secret, Date.now()));
  await page.getByTestId("continue-to-admin").click();
  await expect(page).toHaveURL(/\/en\/admin$/);
}

test("a Business Admin imports products from an Excel file", async ({ page }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const name = `TEST import ${id}`;
  const [category] = await sql<{ id: string }>("INSERT INTO categories DEFAULT VALUES RETURNING id");
  await sql("INSERT INTO category_translations (category_id, locale, name, slug, search_name) VALUES ($1, 'en', $2, $3, $4), ($1, 'fa', $2, $3, $4)", [category!.id, name, `test-e2e-import-${id}`, name.toLowerCase()]);
  await signInBusinessAdmin(page);
  await page.goto("/en/admin/imports");
  await expect(page.getByTestId("admin-imports-heading")).toBeVisible();
  const file = writeXlsx([
    {
      name: "products",
      rows: [
        ["کد کالا", "اسم محصول", "اسم انگلیسی محصول", "دسته بندی", "قیمت به تومان"],
        [`E2E-A-${id}`, `TEST لنت ${id}`, `TEST pads ${id}`, name, "۱۲۰٬۰۰۰"],
        [`E2E-B-${id}`, "", "", `nowhere ${id}`, ""],
        ["", "TEST", "", "", ""],
      ],
    },
  ]);
  await page.getByLabel("Excel file").setInputFiles({ name: `test-${id}.xlsx`, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(file) });
  await expect(page.getByTestId("admin-import-file-name")).toHaveText(`test-${id}.xlsx`);
  await page.getByTestId("admin-import-upload-submit").click();
  // Uploading opens the file's check report (the preview step) straight away.
  await expect(page).toHaveURL(/\/en\/admin\/imports\/[0-9a-f-]{36}$/);

  // The page refreshes itself while the file is checked.
  await expect(page.getByTestId("admin-import-status")).toHaveText("Checked", { timeout: 90_000 });
  await expect(page.getByTestId("admin-import-create")).toHaveText("2");
  await expect(page.getByTestId("admin-import-invalid")).toHaveText("1");
  await expect(page.getByTestId("admin-import-problem")).toContainText("product code is empty");
  await expect(page.getByTestId("admin-import-preview-row").first()).toContainText(name);
  await expect(page.getByTestId("admin-import-preview-row").nth(1)).toContainText("category not found");

  await page.getByTestId("admin-import-confirm-submit").click();
  await expect(page.getByTestId("admin-import-status")).toHaveText("Done", { timeout: 90_000 });
  await expect(page.getByTestId("admin-import-applied")).toHaveText("2");
  const products = await sql<{ sku: string; price: string; status: string; primary_category_id: string | null }>(
    "SELECT v.sku, v.price::text, p.status::text, p.primary_category_id FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.sku = ANY($1) ORDER BY v.sku",
    [[`E2E-A-${id}`, `E2E-B-${id}`]],
  );
  expect(products).toEqual([
    { sku: `E2E-A-${id}`, price: "1200000", status: "draft", primary_category_id: category!.id },
    { sku: `E2E-B-${id}`, price: "0", status: "draft", primary_category_id: null },
  ]);
});
