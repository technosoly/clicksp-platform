import { expect, test } from "@playwright/test";

/**
 * The brand tiles at the end of the home page: six logos, two per row on
 * phones and three on desktops, an orange glow on hover (desktop) or while a
 * row crosses the middle of the screen (touch), and a "back to top" button
 * that scrolls the page all the way up.
 */
for (const locale of ["fa", "en"] as const) {
  test(`brand tiles and back to top (${locale})`, async ({ page }, testInfo) => {
    await page.goto(`/${locale}`);
    const tiles = page.getByTestId("home-brand");
    await expect(tiles).toHaveCount(6);
    await expect(tiles.nth(3).locator("img")).toHaveAttribute("alt", "GP Kompozit");

    const mobile = testInfo.project.name === "mobile";
    const top = async (i: number) => Math.round((await tiles.nth(i).boundingBox())!.y);
    // Phones: rows of two; desktop: rows of three.
    expect(await top(1)).toBe(await top(0));
    if (mobile) expect(await top(2)).toBeGreaterThan(await top(1));
    else expect(await top(2)).toBe(await top(0));

    const glow = async (i: number) => tiles.nth(i).evaluate((el) => getComputedStyle(el).boxShadow);
    const resting = await glow(0);
    if (mobile) {
      // Bring the first row to the middle of the screen: it lights up.
      await tiles.nth(0).evaluate((el) => {
        const r = el.getBoundingClientRect();
        window.scrollBy(0, r.top + r.height / 2 - window.innerHeight / 2);
      });
      await expect(tiles.nth(0)).toHaveAttribute("data-lit", "");
      await expect(tiles.nth(5)).not.toHaveAttribute("data-lit", "");
    } else {
      await tiles.nth(0).hover();
      await expect.poll(() => glow(0)).not.toBe(resting);
    }

    // The curved orange line closes the band: below the tiles, right above the footer.
    const edge = page.getByTestId("home-brands-edge-bottom");
    const edgeBox = (await edge.boundingBox())!;
    const lastTile = (await tiles.nth(5).boundingBox())!;
    const footer = (await page.locator("footer").boundingBox())!;
    expect(edgeBox.y).toBeGreaterThan(lastTile.y + lastTile.height);
    expect(Math.abs(edgeBox.y + edgeBox.height - footer.y)).toBeLessThanOrEqual(2);

    const button = page.getByTestId("back-to-top");
    await expect(button).toHaveText(locale === "fa" ? "بازگشت به بالای صفحه" : "Back to top");
    await button.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await button.click();
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4000 }).toBe(0);
  });
}

// The tiles come in from the sides; the band clips them, so the page never grows wider than the
// screen on phones while they move (it could be nudged left and right with a finger).
test("incoming brand tiles do not widen the page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "the tiles come in from past the screen edges on phones only");
  await page.goto("/fa");
  await expect(page.getByTestId("home-brands")).toHaveAttribute("data-enter", "");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  let widest = 0;
  for (let y = 0; y <= height; y += 300) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
    widest = Math.max(widest, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  }
  await expect(page.getByTestId("home-brands")).toHaveAttribute("data-enter", "in");
  expect(widest).toBeLessThanOrEqual(0);
});
