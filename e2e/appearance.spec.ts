import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { hashPassword } from "../src/lib/security/password";
import { totp } from "../src/lib/security/totp";

/**
 * The page appearance editor end to end. Only the Super Admin opens it; the
 * preview shows a change before it is saved; publishing puts it on the site;
 * the code box stays locked until the "are you sure?" question is answered.
 * The text is synthetic and marked TEST. Each test that publishes puts an
 * empty look back afterwards, so other tests see the built-in design.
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

test.describe.configure({ mode: "serial" });

test("Business Admin and Store Staff can't open the appearance editor", async ({ page }) => {
  for (const role of ["business_admin", "store_staff"]) {
    await page.context().clearCookies();
    await signIn(page, role);
    const nav = await page.locator('a[href^="/en/admin"]').evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(nav, role).not.toContain("/en/admin/appearance");
    const response = await page.goto("/en/admin/appearance");
    expect(response?.status(), role).toBe(403);
  }
});

test("the Super Admin restyles a heading, previews it and publishes it", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the look is shared; the desktop project writes it");
  const userId = await signIn(page, "super_admin");
  try {
    await page.goto("/en/admin/appearance");
    await page.getByTestId("look-page").selectOption("home");
    const frame = page.frameLocator('[data-testid="look-preview-frame"]');
    const heading = frame.locator('[data-look="home.latestHeading"]');
    await expect(heading).toBeVisible();

    // A size change shows in the preview before anything is saved.
    await page.getByTestId("look-element").filter({ hasText: "Latest products heading" }).click();
    await page.getByLabel("Text size").fill("41");
    await expect(heading).toHaveCSS("font-size", "41px");

    // The mobile view shows the phone width, and the desktop size carries over.
    await page.getByTestId("look-device-mobile").click();
    await expect(heading).toHaveCSS("font-size", "41px");
    await page.getByTestId("look-device-desktop").click();

    await expect(page.getByTestId("look-save-state")).toContainText(/saved/i);
    // Visitors still see the published look.
    const visitor = await page.context().browser()!.newPage();
    await visitor.goto("/en");
    await expect(visitor.locator('[data-look="home.latestHeading"]')).not.toHaveCSS("font-size", "41px");

    await page.getByTestId("look-publish").click();
    await page.getByTestId("look-publish-dialog-confirm").click();
    await expect(page.getByTestId("look-notice")).toBeVisible();
    await expect(page.getByTestId("look-publish")).toBeDisabled();

    // The published look reaches visitors within the cache time.
    await expect(async () => {
      await visitor.goto("/en");
      await expect(visitor.locator('[data-look="home.latestHeading"]')).toHaveCSS("font-size", "41px", { timeout: 1000 });
    }).toPass({ timeout: 45_000 });
    await visitor.close();
  } finally {
    await resetLook(userId);
  }
});

test("the code box stays locked until the Super Admin confirms", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the look is shared; the desktop project writes it");
  const userId = await signIn(page, "super_admin");
  try {
    await page.goto("/en/admin/appearance");
    await page.getByTestId("look-page").selectOption("home");
    await page.getByTestId("look-tab-code").click();
    await expect(page.getByTestId("look-code-input")).toHaveCount(0);
    await page.getByTestId("look-code-unlock").click();
    // Cancelling keeps it locked.
    await page.getByTestId("look-code-confirm-cancel").click();
    await expect(page.getByTestId("look-code-input")).toHaveCount(0);
    await page.getByTestId("look-code-unlock").click();
    await page.getByTestId("look-code-confirm-confirm").click();

    // Anything that could load or run something is refused.
    await page.getByTestId("look-code-input").fill('body { background: url("https://evil.test/x.png") }');
    await expect(page.locator("#look-code-status")).toHaveAttribute("role", "alert");
    await page.getByTestId("look-code-input").fill('[data-look="home.latestHeading"] { color: rgb(1, 2, 3); }');
    await expect(page.locator("#look-code-status")).toHaveAttribute("role", "status");
    const frame = page.frameLocator('[data-testid="look-preview-frame"]');
    await expect(frame.locator('[data-look="home.latestHeading"]')).toHaveCSS("color", "rgb(1, 2, 3)");
  } finally {
    await resetLook(userId);
  }
});

test("the Super Admin changes the site's name, announcement, footer and social links", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the setting is shared; the desktop project writes it");
  const id = randomUUID().slice(0, 8);
  await signIn(page, "super_admin");
  try {
    await page.goto("/en/admin/appearance");
    await page.getByTestId("look-page").selectOption("site");
    await page.getByTestId("look-tab-content").click();
    await page.getByTestId("look-site-name-fa").fill(`TEST نام ${id}`);
    await page.getByTestId("look-site-form-submit").click();
    await expect(page.getByTestId("look-site-form").getByTestId("form-success")).toContainText("Saved");

    await page.getByTestId("look-page").selectOption("header");
    await page.getByTestId("look-tab-content").click();
    await page.getByTestId("look-announcement-enabled").check();
    await page.getByTestId("look-announcement-fa").fill(`TEST اطلاعیه ${id}`);
    await page.getByTestId("look-announcement-form-submit").click();
    await expect(page.getByTestId("look-announcement-form").getByTestId("form-success")).toContainText("Saved");

    await page.getByTestId("look-page").selectOption("footer");
    await page.getByTestId("look-tab-content").click();
    await page.getByTestId("look-site-footerNote-fa").fill(`TEST فوتر ${id}`);
    await page.getByTestId("look-social-telegram").fill("https://evil.test/x");
    await page.getByTestId("look-footer-form-submit").click();
    await expect(page.getByTestId("look-footer-form").getByTestId("form-error")).toContainText("Telegram");
    await page.getByTestId("look-social-telegram").fill("https://t.me/TEST");
    await page.getByTestId("look-social-instagram").fill("https://www.instagram.com/TEST");
    await page.getByTestId("look-footer-form-submit").click();
    await expect(page.getByTestId("look-footer-form").getByTestId("form-success")).toContainText("Saved");

    await page.goto("/fa");
    await expect(page.getByTestId("header-site-name")).toHaveText(`TEST نام ${id}`);
    await expect(page.getByTestId("announcement-bar")).toContainText(`TEST اطلاعیه ${id}`);
    await expect(page.getByTestId("footer-note")).toHaveText(`TEST فوتر ${id}`);
    await expect(page.getByTestId("footer-social").getByRole("link", { name: "اینستاگرام" })).toHaveAttribute("href", "https://www.instagram.com/TEST");
  } finally {
    await sql("DELETE FROM store_settings WHERE key = 'store.site'");
  }
});
