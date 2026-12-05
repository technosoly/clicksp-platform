import { describe, expect, it } from "vitest";
import { parseHref } from "../domain/links";

describe("links typed into the appearance editor", () => {
  it("takes store paths and https addresses", () => {
    expect(parseHref("/c/brakes")).toEqual({ kind: "internal", path: "/c/brakes" });
    expect(parseHref("/fa/pages/about")).toEqual({ kind: "internal", path: "/pages/about" });
    expect(parseHref("/en")).toEqual({ kind: "internal", path: "/" });
    expect(parseHref("https://example.ir/x")).toEqual({ kind: "external", url: "https://example.ir/x" });
  });

  it("refuses anything that could leave the store unexpectedly or run code", () => {
    for (const bad of ["/fa//evil.example", "/en/\\evil.example", "/..//evil.example", "/a/../b", "/%2e%2e/x", "/.", "javascript:alert(1)", "//evil.example", "/\\evil.example", "http://example.ir", "https://user:pw@example.ir", "data:text/html,x", "c/brakes", "/a b", "/a\u0000", "https://localhost", "/c/\u202Eexe", ""]) {
      expect(parseHref(bad)).toBeNull();
    }
  });
});
