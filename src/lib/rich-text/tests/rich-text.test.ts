import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichText } from "@/components/rich-text";
import { descriptionToPlainText, parseDescription, sanitizeDescription } from "@/lib/rich-text";
import { DESCRIPTION_EMOJIS, emojiCodePoints } from "@/lib/rich-text/emoji";

const html = (text: string) => renderToStaticMarkup(createElement(RichText, { text }));

describe("parseDescription", () => {
  it("reads plain text written before the editor as paragraphs", () => {
    expect(parseDescription("لنت ترمز اصلی\nمناسب هوندا\n\nگارانتی دارد")).toEqual([
      { type: "paragraph", lines: [[{ type: "text", text: "لنت ترمز اصلی" }], [{ type: "text", text: "مناسب هوندا" }]] },
      { type: "paragraph", lines: [[{ type: "text", text: "گارانتی دارد" }]] },
    ]);
  });

  it("groups dot and star points into separate lists", () => {
    const blocks = parseDescription("• یک\n- دو\n★ سه\n* چهار");
    expect(blocks.map((b) => (b.type === "list" ? [b.bullet, b.items.length] : b.type))).toEqual([
      ["dot", 2],
      ["star", 2],
    ]);
  });

  it("keeps [125] and *word* in plain text", () => {
    expect(sanitizeDescription("برای *موتور* [125]")).toBe("برای *موتور* [125]");
  });

  it("nests sizes and closes unclosed ones at the line end", () => {
    expect(parseDescription("[xl]big [sm]small")).toEqual([
      { type: "paragraph", lines: [[{ type: "size", size: "xl", children: [{ type: "text", text: "big " }, { type: "size", size: "sm", children: [{ type: "text", text: "small" }] }] }]] },
    ]);
  });
});

describe("sanitizeDescription", () => {
  it("drops stray closing marks and empty sizes, closes open ones", () => {
    expect(sanitizeDescription("[/lg]a [lg][/lg]b [xl]c")).toBe("a b [xl]c[/xl]");
  });

  it("does not let a size reach past its line", () => {
    expect(sanitizeDescription("[lg]one\ntwo[/lg]")).toBe("[lg]one[/lg]\ntwo");
  });

  it("writes points with • and ★ and removes extra blank lines", () => {
    expect(sanitizeDescription("- a  \n*  b\n\n\n\nc\n\n\nd")).toBe("• a\n★ b\nc\n\nd");
  });

  it("removes control and direction-override characters", () => {
    expect(sanitizeDescription("a\u0000b‮c⁦d\u0007e\r\nf")).toBe("abcde\nf");
  });

  it("treats unknown marks and HTML as text, never as markup", () => {
    expect(sanitizeDescription("[size=99]x[/size] [b]y[/b] <b>z</b>")).toBe("[size=99]x[/size] [b]y[/b] <b>z</b>");
  });

  it("limits how deep sizes nest", () => {
    expect(sanitizeDescription("[sm][lg][xl][sm]x")).toBe("[sm][lg][xl]x[/xl][/lg][/sm]");
  });

  it("keeps emojis, ZWNJ and emoji joiners", () => {
    const text = "✅ می‌شود 👍🏽 🏍️ ❤️‍🔥";
    expect(sanitizeDescription(text)).toBe(text);
  });

  it("drops a closing mark before a point", () => {
    expect(sanitizeDescription("[/xl]★ x")).toBe("★ x");
  });

  it("is stable: cleaning twice changes nothing", () => {
    const once = sanitizeDescription("[/xl]★x\n- [lg]y\n\n\n[sm]z");
    expect(sanitizeDescription(once)).toBe(once);
  });
});

describe("RichText rendering", () => {
  it("escapes HTML and script in the text", () => {
    const out = html('<script>alert(1)</script><img src=x onerror="alert(2)"> [lg]<b>x</b>[/lg]');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<b>");
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain('<span class="text-[1.2em] leading-[1.6]">&lt;b&gt;x&lt;/b&gt;</span>');
  });

  it("never puts description text into attributes", () => {
    const out = html('• " onmouseover="alert(1)\n[lg" style="x]y');
    expect(out).not.toMatch(/onmouseover="/);
    expect(out).not.toMatch(/style="/);
  });

  it("shows points as lists and lines with breaks", () => {
    const out = html("a\nb\n• c\n★ d");
    expect(out).toContain("a<br/>b");
    expect(out).toContain('data-bullet="dot"');
    expect(out).toContain('data-bullet="star"');
  });

  it("shows nothing for an empty description", () => {
    expect(html("  \n\n ")).toBe("");
  });
});

describe("descriptionToPlainText", () => {
  it("takes out the size marks and keeps points", () => {
    expect(descriptionToPlainText("[xl]لنت[/xl] اصلی\n- یک\n* دو")).toBe("لنت اصلی\n• یک\n★ دو");
  });

  it("makes one line without points for meta descriptions", () => {
    expect(descriptionToPlainText("[lg]a[/lg]\n• b\n\n★ c", { oneLine: true })).toBe("a b c");
  });

  it("handles a missing description", () => {
    expect(descriptionToPlainText(null)).toBe("");
  });
});

describe("emoji font", () => {
  it("offers each emoji once", () => {
    expect(new Set(DESCRIPTION_EMOJIS).size).toBe(DESCRIPTION_EMOJIS.length);
  });

  it("covers exactly the editor's emojis in the CSS unicode-range", () => {
    const css = readFileSync(new URL("../../../../app/globals.css", import.meta.url), "utf8");
    const range = /font-family: "Clicksp Emoji";[\s\S]*?unicode-range: ([^;]+);/.exec(css)?.[1] ?? "";
    const listed = range.split(",").map((r) => parseInt(r.trim().slice(2), 16));
    expect(listed).toEqual(emojiCodePoints());
  });
});
