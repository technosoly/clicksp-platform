import { expect, test } from "@playwright/test";

/**
 * Enamad's ownership checker reads the raw HTML, so the tag must be in the
 * server-rendered <head>, not added by client JavaScript.
 */
const TAG = /<head>(?:(?!<\/head>)[\s\S])*<meta name="enamad" content="763104948"\/?>/;

test.describe("Enamad meta tag", () => {
  for (const path of ["/", "/fa", "/en"]) {
    test(`raw HTML of ${path} has the tag in <head>`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.ok()).toBe(true);
      expect(await res.text()).toMatch(TAG);
    });
  }
});
