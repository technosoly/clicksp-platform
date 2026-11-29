import { expect, test } from "@playwright/test";

test.describe("store header", () => {
  test("Persian header: search hint, shop/about/contact, cart, small language switcher, categories menu", async ({ page }, testInfo) => {
    await page.goto("/fa");
    await expect(page.getByTestId("header-search").getByRole("searchbox")).toHaveAttribute("placeholder", "نام قطعه یا کد کالا");
    const prefix = testInfo.project.name === "desktop" ? "header" : "bar";
    await expect(page.getByTestId(`${prefix}-shop`)).toHaveText("فروشگاه");
    await expect(page.getByTestId(`${prefix}-about`)).toHaveAttribute("href", "/fa/about");
    await expect(page.getByTestId(`${prefix}-contact`)).toHaveAttribute("href", "/fa/contact");
    await expect(page.getByTestId("header-cart")).toHaveAttribute("href", "/fa/cart");
    await expect(page.getByTestId("lang-en")).toBeVisible();

    await page.getByTestId("mega-menu-toggle").click();
    await expect(page.getByTestId("mega-menu-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("mega-menu-panel")).toBeHidden();

    await page.getByTestId(`${prefix}-shop`).click();
    await expect(page).toHaveURL(/\/fa\/shop$/);
    await expect(page.getByTestId("shop-heading")).toHaveText("فروشگاه");
  });
});
