import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The locale proxy must never redirect files served from public/ at the site
// root (e.g. a site-verification file a provider asks for).
describe("public root files", () => {
  // proxy.ts imports next/server, which vitest can't load, so read its matcher as text.
  const source = readFileSync(join(process.cwd(), "proxy.ts"), "utf8");
  const pattern = /matcher:\s*"((?:[^"\\]|\\.)*)"/.exec(source)?.[1];
  if (!pattern) throw new Error("matcher not found in proxy.ts");
  const matcher = new RegExp(`^${JSON.parse(`"${pattern}"`)}$`);

  it("serves root files with an extension without the locale proxy", () => {
    expect(matcher.test("/verify-file.js")).toBe(false);
    expect(matcher.test("/robots.txt")).toBe(false);
    expect(matcher.test("/fa")).toBe(true);
  });
});
