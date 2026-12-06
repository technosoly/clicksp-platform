import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { hashPassword } from "../src/lib/security/password";
import { totp } from "../src/lib/security/totp";
import { defaultDocument } from "../src/modules/pagebuilder/domain/pages";

/**
 * The page builder end to end. Only the Super Admin opens it; the canvas
 * shows a change before it is saved; publishing puts it on the site; code
 * stays locked until the "are you sure?" question is answered. The text is
 * synthetic and marked TEST. Each test that publishes puts the built-in page
 * back afterwards (revisions are append-only), so other tests see the
 * built-in design.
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

async function signIn(page: Page, role: string): Promise<string> {
  const username = `test-e2e-${randomUUID().slice(0, 8)}`;
  const [user] = await sql<{ id: string }>("INSERT INTO users (username, name) VALUES ($1, 'E2E Look') RETURNING id", [username]);
  await sql("INSERT INTO auth_accounts (user_id, provider_id, account_id, password_hash) VALUES ($1::uuid, 'credential', $2, $3)", [user!.id, user!.id, await hashPassword(PASSWORD)]);
  await sql("INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = $2", [user!.id, role]);
  await page.goto("/en/admin/login");
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByTestId("admin-login-submit").click();
  await expect(page).toHaveURL(/\/en\/admin\/mfa\/setup$/);
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code from the app").fill(totp(secret, Date.now()));
  await page.getByTestId("continue-to-admin").click();
  await expect(page).toHaveURL(/\/en\/admin$/);
  return user!.id;
}

/** Publishes an empty look (revisions are append-only, so the newest one is made empty) and drops the draft. */
async function resetLook(userId: string) {
  await sql(
    `INSERT INTO appearance_revisions (revision_no, document, published_by)
     SELECT COALESCE(MAX(revision_no), 0) + 1, '{"v":1,"tokens":{},"pages":{},"text":{}}'::jsonb, $1::uuid FROM appearance_revisions`,
    [userId],
  );
  await sql("DELETE FROM appearance_drafts");
}

/** Publishes the built-in home page again and drops its draft changes. */
async function resetHome(userId: string) {
  const doc = JSON.stringify(defaultDocument("home"));
  await sql(
    `INSERT INTO builder_page_revisions (page_id, revision_no, document, published_by)
     SELECT p.id, COALESCE(MAX(r.revision_no), 0) + 1, $1::jsonb, $2::uuid FROM builder_pages p LEFT JOIN builder_page_revisions r ON r.page_id = p.id WHERE p.system_key = 'home' GROUP BY p.id`,
    [doc, userId],
  );
  await sql("UPDATE builder_pages SET draft = $1::jsonb, draft_version = draft_version + 1 WHERE system_key = 'home'", [doc]);
}

const canvas = (page: Page) => page.frameLocator('[data-testid="pb-canvas-frame"]');

test.describe.configure({ mode: "serial" });

test("Business Admin and Store Staff can't open the page builder", async ({ page }) => {
  for (const role of ["business_admin", "store_staff"]) {
    await page.context().clearCookies();
    await signIn(page, role);
    const nav = await page.locator('a[href^="/en/admin"]').evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(nav, role).not.toContain("/en/admin/builder");
    const response = await page.goto("/en/admin/builder");
    expect(response?.status(), role).toBe(403);
  }
});

test("a draft is never shown outside the Super Admin's builder frame", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the pages are shared; the desktop project writes them");
  const marker = `TEST DRAFT ${randomUUID().slice(0, 6)}`;
  const doc = defaultDocument("home");
  doc.nodes.push({ id: `t${randomUUID().replace(/-/g, "").slice(0, 10)}`, type: "heading", props: { text: { en: marker, fa: marker }, tag: "h2" } });
  const [home] = await sql<{ id: string }>("UPDATE builder_pages SET draft = $1::jsonb, draft_version = draft_version + 1 WHERE system_key = 'home' RETURNING id", [JSON.stringify(doc)]);
  const url = `/en?look-preview=1&pb-edit=${home!.id}`;
  let userId: string | null = null;
  try {
    // A visitor, with or without a forged header.
    let html = await (await page.request.get(url)).text();
    expect(html).not.toContain(marker);
    html = await (await page.request.get("/en", { headers: { "x-pb-edit": home!.id } })).text();
    expect(html).not.toContain(marker);
    // Business Admin and Store Staff.
    for (const role of ["business_admin", "store_staff"]) {
      await page.context().clearCookies();
      await signIn(page, role);
      html = await (await page.request.get(url, { headers: { "sec-fetch-dest": "iframe" } })).text();
      expect(html, role).not.toContain(marker);
    }
    // The Super Admin, but not inside the builder's frame.
    await page.context().clearCookies();
    userId = await signIn(page, "super_admin");
    await page.goto(url);
    expect(await page.content()).not.toContain(marker);
  } finally {
    if (userId) await resetHome(userId);
    else await sql("UPDATE builder_pages SET draft = $1::jsonb, draft_version = draft_version + 1 WHERE system_key = 'home'", [JSON.stringify(defaultDocument("home"))]);
  }
});

test("the Super Admin adds a heading, styles it per screen size and publishes it", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the pages are shared; the desktop project writes them");
  const userId = await signIn(page, "super_admin");
  const text = `TEST ${randomUUID().slice(0, 6)}`;
  try {
    await page.goto("/en/admin/builder");
    await expect(canvas(page).locator("[data-pb-canvas]")).toBeAttached({ timeout: 60_000 });
    await page.getByTestId("pb-add-heading").click();
    const heading = canvas(page).locator('[data-pb-type="heading"]').first();
    await expect(heading).toBeVisible();

    // Content and style show in the canvas before anything is published.
    await page.getByTestId("pb-inspector").locator('input[lang="en"]').first().fill(text);
    await page.getByTestId("pb-tab-style").click();
    await page.getByLabel("Text size").first().fill("41px");
    await expect(heading).toHaveCSS("font-size", "41px");
    await page.getByTestId("pb-device-mobile").click();
    await page.getByLabel("Text size").first().fill("22px");
    await expect(heading).toHaveCSS("font-size", "22px");
    await page.getByTestId("pb-device-desktop").click();
    await expect(heading).toHaveCSS("font-size", "41px");
    await expect(page.getByTestId("pb-save-state")).toContainText(/saved/i, { timeout: 15_000 });

    // Visitors still see the published page.
    const visitor = await page.context().browser()!.newPage();
    await visitor.goto("/en");
    await expect(visitor.getByText(text)).toHaveCount(0);

    await page.getByTestId("pb-publish").click();
    await page.getByTestId("pb-publish-dialog-confirm").click();
    await expect(page.getByTestId("pb-notice")).toBeVisible();

    // The published page reaches visitors within the cache time, without the editor's code.
    await expect(async () => {
      await visitor.goto("/en");
      await expect(visitor.getByText(text)).toHaveCSS("font-size", "41px", { timeout: 1000 });
    }).toPass({ timeout: 45_000 });
    await expect(visitor.locator("[data-pb-canvas], [data-pb-id]")).toHaveCount(0);
    await visitor.close();
  } finally {
    await resetHome(userId);
  }
});

test("code stays locked until the Super Admin confirms, and unsafe CSS is refused", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the pages are shared; the desktop project writes them");
  const userId = await signIn(page, "super_admin");
  try {
    await page.goto("/en/admin/builder");
    await expect(canvas(page).locator("[data-pb-canvas]")).toBeAttached({ timeout: 60_000 });
    await page.getByTestId("pb-add-heading").click();
    await page.getByTestId("pb-tab-advanced").click();
    await page.getByTestId("pb-inspector").getByRole("button", { name: "Custom CSS" }).click();
    const box = page.getByTestId("pb-inspector").locator("textarea");
    await expect(box).toHaveCount(0);
    await page.getByRole("button", { name: "Unlock code editing" }).click();
    await page.getByTestId("pb-unlock-dialog-cancel").click();
    await expect(box).toHaveCount(0);
    await page.getByRole("button", { name: "Unlock code editing" }).click();
    await page.getByTestId("pb-unlock-dialog-confirm").click();

    await box.fill('selector { background: url("https://evil.test/x.png") }');
    await expect(page.getByTestId("pb-inspector").getByRole("alert")).toBeVisible();
    await box.fill("selector { color: rgb(1, 2, 3); }");
    await expect(canvas(page).locator('[data-pb-type="heading"]').first()).toHaveCSS("color", "rgb(1, 2, 3)");
  } finally {
    await resetHome(userId);
  }
});

test("the Super Admin changes the site's name from the site settings", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the setting is shared; the desktop project writes it");
  const id = randomUUID().slice(0, 8);
  await signIn(page, "super_admin");
  try {
    await page.goto("/en/admin/builder");
    await page.getByTestId("pb-left-global").click();
    await page.getByTestId("look-site-name-fa").fill(`TEST نام ${id}`);
    await page.getByTestId("look-site-form-submit").click();
    await expect(page.getByTestId("look-site-form").getByTestId("form-success")).toContainText("Saved");
    await page.goto("/fa");
    await expect(page.getByTestId("header-site-name")).toHaveText(`TEST نام ${id}`);
  } finally {
    await sql("DELETE FROM store_settings WHERE key = 'store.site'");
  }
});
