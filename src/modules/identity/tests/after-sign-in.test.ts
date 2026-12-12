import { describe, expect, it } from "vitest";
import { afterSignIn } from "../api/after-sign-in";

describe("afterSignIn", () => {
  it("keeps the account, cart, checkout and product pages", () => {
    for (const path of ["/account", "/cart", "/checkout", "/p/brake-pad-cg125", "/p/لنت-ترمز"]) expect(afterSignIn(path)).toBe(path);
  });

  it("sends anything else to the account page", () => {
    for (const bad of [null, undefined, 42, "", "https://evil.example", "//evil.example", "/p/", "/p/a/b", "/p/a?x=1", "/p/a#x", "/p/..", "/p/a\\b", "/p/a b", "/admin", "/p//evil.example"]) {
      expect(afterSignIn(bad)).toBe("/account");
    }
  });
});
