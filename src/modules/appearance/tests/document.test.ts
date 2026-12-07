import { describe, expect, it } from "vitest";
import { checkCss, checkText, cleanDocument, documentCss, dropRetired, EMPTY_DOCUMENT, messageArgs, pageCss, readDocument, toIcu, tokensCss, validateDocument, type LookDocument } from "../domain/document";
import { messageAt, withOverrides, type Messages } from "../domain/messages";
import { isEditableTextKey } from "../domain/registry";

/** Synthetic messages shaped like the real files: a plain one, one with a placeholder, and a plural one. */
const MESSAGES: Record<"fa" | "en", Messages> = {
  fa: { Shop: { categories: "دسته‌بندی‌ها", productCount: "{count} کالا", plural: "{n, plural, one {#} other {#}}" } },
  en: { Shop: { categories: "Categories", productCount: "{count} items", plural: "{n, plural, one {#} other {#}}" } },
};
const builtIn = (key: string, locale: "fa" | "en") => messageAt(MESSAGES[locale], key);
const doc = (over: Partial<LookDocument>): LookDocument => ({ ...EMPTY_DOCUMENT, ...over });

describe("custom CSS", () => {
  it("accepts ordinary rules, media queries and comments", () => {
    expect(checkCss("")).toBeNull();
    expect(checkCss('[data-look="home.hero"] { color: #123; } /* note */ @media (max-width: 600px) { a { gap: 4px } }')).toBeNull();
    expect(checkCss("a::before { content: 'x'; }")).toBeNull();
  });

  it.each([
    "body { background: url(https://evil.test/x.png) }",
    "body { background: URL (x) }",
    "body { background: u/**/rl(x) }",
    "@import 'x.css';",
    "@font-face { font-family: x }",
    "a { background: image-set('x' 1x) }",
    "a { behavior: x }",
    "a { width: expression(alert(1)) }",
    "a { -moz-binding: x }",
    "</style><script>alert(1)</script>",
    "a { content: '\\3c' }",
    "a { content: '&#60;' }",
  ])("refuses %s", (css) => {
    expect(checkCss(css)).toBe("forbidden");
  });

  it("refuses CSS that could swallow or break out of the rules around it", () => {
    expect(checkCss("a { color: red")).toBe("unbalanced");
    expect(checkCss("a { color: red } }")).toBe("unbalanced");
    expect(checkCss("a { content: 'x }")).toBe("unbalanced");
    expect(checkCss("a { color: red } /* open")).toBe("unbalanced");
    expect(checkCss("a { color: red }\u0000")).toBe("control");
    expect(checkCss("a{}".repeat(10_000))).toBe("too_long");
  });
});

describe("wording", () => {
  it("knows which messages are plain text", () => {
    expect(messageArgs("سلام")).toEqual([]);
    expect(messageArgs("{count} کالا از {total}")).toEqual(["count", "total"]);
    expect(messageArgs("{n, plural, one {#} other {#}}")).toBeNull();
    expect(messageArgs("<b>x</b>")).toBeNull();
  });

  it("keeps the same placeholders and refuses markup and line breaks", () => {
    expect(checkText("", "{count} کالا")).toBeNull();
    expect(checkText("تعداد: {count}", "{count} کالا")).toBeNull();
    expect(checkText("تعداد", "{count} کالا")).toBe("placeholders");
    expect(checkText("{other}", "{count} کالا")).toBe("placeholders");
    expect(checkText("<img src=x>", "x")).toBe("markup");
    expect(checkText("a\nb", "x")).toBe("control");
    expect(checkText("x".repeat(601), "x")).toBe("too_long");
  });

  it("shows apostrophes as typed", () => {
    expect(toIcu("Rider's parts")).toBe("Rider''s parts");
  });

  it("puts replacement wording into one language's messages without changing the rest", () => {
    const out = withOverrides(MESSAGES.fa, { "Shop.categories": { fa: "گروه‌ها", en: "Groups" }, "Shop.plural": { fa: "x" }, "Shop.missing": { fa: "x" } }, "fa");
    expect(messageAt(out, "Shop.categories")).toBe("گروه‌ها");
    expect(messageAt(out, "Shop.plural")).toBe(messageAt(MESSAGES.fa, "Shop.plural"));
    expect(messageAt(out, "Shop.missing")).toBeNull();
    expect(messageAt(MESSAGES.fa, "Shop.categories")).toBe("دسته‌بندی‌ها");
  });
});

describe("documents", () => {
  it("drops styles of parts the site no longer has, so a later save isn't refused", () => {
    const stored = doc({
      pages: {
        about: { elements: { story: { desktop: { color: "#111111" } }, tagline: { desktop: { hidden: true } } } },
        footer: { elements: { reach: { desktop: { order: 2 } }, quick: { desktop: { order: 3 } } } },
        ["retiredPage" as "home"]: { css: "a { color: #000; }" },
      },
    });
    expect("error" in validateDocument(stored, builtIn)).toBe(true);
    const clean = dropRetired(stored);
    expect(clean.pages).toEqual({ about: { elements: {} }, footer: { elements: { reach: { desktop: { order: 2 } }, quick: { desktop: { order: 3 } } } } });
    expect(validateDocument(clean, builtIn)).not.toHaveProperty("error");
    expect(readDocument(stored).pages.about?.elements).toEqual({});
  });


  it("accepts element styles, custom CSS and wording for editable messages", () => {
    expect(isEditableTextKey("Shop.categories")).toBe(true);
    const input = doc({
      pages: { home: { elements: { latestHeading: { desktop: { fontSize: 32 }, mobile: { hidden: true } } }, css: "a { gap: 2px }" } },
      text: { "Shop.categories": { fa: "گروه‌ها" }, "Shop.productCount": { en: "{count} parts" } },
    });
    const result = validateDocument(input, builtIn);
    expect("document" in result && result.document).toEqual(input);
  });

  it.each([
    [{ pages: { nowhere: {} } }, "unknown_page"],
    [{ pages: { home: { elements: { noSuchThing: { desktop: { fontSize: 20 } } } } } }, "unknown_element"],
    [{ pages: { home: { css: "a { background: url(x) }" } } }, "css_forbidden"],
    [{ text: { "Admin.nav.appearance": { fa: "x" } } }, "not_editable"],
    [{ text: { "Shop.productCount": { fa: "بدون شمارش" } } }, "text_placeholders"],
    [{ pages: { home: { elements: { latestHeading: { desktop: { fontSize: 9000 } } } } } }, "invalid"],
    [{ pages: { home: { elements: { latestHeading: { desktop: { color: "red;}body{x" } } } } } }, "invalid"],
    [{ tokens: { "brand-orange": "url(x)" } }, "invalid"],
    [{ extra: 1 }, "invalid"],
  ])("refuses %j (%s)", (over, problem) => {
    const result = validateDocument({ ...EMPTY_DOCUMENT, ...over }, builtIn);
    expect("error" in result && result.error.problem).toBe(problem);
  });

  it("drops empty entries and reads a broken stored document as empty", () => {
    expect(cleanDocument(doc({ pages: { home: { elements: { hero: { desktop: {} } }, css: "  " } }, text: { "Shop.categories": {} } }))).toEqual(EMPTY_DOCUMENT);
    expect(readDocument({ v: 2 })).toEqual(EMPTY_DOCUMENT);
    expect(readDocument(null)).toEqual(EMPTY_DOCUMENT);
  });
});

describe("generated CSS", () => {
  it("writes desktop rules first, then tablet and phone media queries, then the custom CSS", () => {
    const css = pageCss("home", { elements: { latestHeading: { desktop: { fontSize: 32 }, tablet: { fontSize: 28 }, mobile: { hidden: true } } }, css: "a{gap:1px}" });
    expect(css).toBe(
      [
        '[data-look="home.latestHeading"]{font-size:32px}',
        '@media (max-width: 1023.98px){\n[data-look="home.latestHeading"]{font-size:28px}\n}',
        '@media (max-width: 639.98px){\n[data-look="home.latestHeading"]{display:none}\n}',
        "a{gap:1px}",
      ].join("\n"),
    );
  });

  it("shows a hidden element again with revert-layer and leaves out unsafe custom CSS", () => {
    expect(pageCss("home", { elements: { latestHeading: { mobile: { hidden: false } } } })).toContain("display:revert-layer");
    expect(pageCss("home", { css: "a { background: url(x) }" })).toBe("");
  });

  it("writes theme colours as the CSS variables globals.css uses", () => {
    expect(tokensCss({ "brand-orange": "#112233", radius: 4, baseSize: 15 })).toBe(":root{--brand-orange:#112233;--radius:4px}\nhtml{font-size:15px}");
    expect(documentCss(doc({ tokens: { primary: "#000000" }, pages: { home: { css: "a{gap:1px}" } } }), ["site"])).toBe(":root{--primary:#000000}");
  });
});
