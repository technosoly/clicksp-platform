import { describe, expect, it } from "vitest";
import { postLink, resendChannels, shouldPost } from "../domain/channels";
import { baleCaption, shorten, telegramCaption, type PostProduct } from "../domain/post-text";

const wording = { price: "قیمت:", priceBefore: "قیمت قبل:", link: "مشاهده و خرید در فروشگاه" };
const product: PostProduct = {
  title: "لنت ترمز جلو <هوندا> & CG",
  shortDescription: "لنت با کیفیت (اصلی) برای *موتور* [125]",
  price: "۱۲۰٬۰۰۰ تومان",
  compareAtPrice: "۱۵۰٬۰۰۰ تومان",
  url: "https://clicksp.ir/fa/p/%D9%84%D9%86%D8%AA",
};

describe("shouldPost (one automatic post per product and channel)", () => {
  it("posts a published product once, and tries a failed one again", () => {
    expect(shouldPost("published", "e1", null)).toBe(true);
    expect(shouldPost("published", "e2", { status: "sent", eventId: "e1" })).toBe(false);
    expect(shouldPost("published", "e1", { status: "sent", eventId: "e1" })).toBe(false);
    expect(shouldPost("published", "e1", { status: "failed", eventId: "e1" })).toBe(true);
  });

  it("send again posts anew, but a repeated delivery of the same request does not", () => {
    expect(shouldPost("resend", "r1", { status: "sent", eventId: "e1" })).toBe(true);
    expect(shouldPost("resend", "r1", { status: "sent", eventId: "r1" })).toBe(false);
    expect(shouldPost("resend", "r1", { status: "failed", eventId: "r1" })).toBe(true);
    expect(shouldPost("resend", "r1", null)).toBe(true);
  });

  it("reads only known channels from a resend payload", () => {
    expect(resendChannels({ channels: ["bale", "whatsapp", 3] })).toEqual(["bale"]);
    expect(resendChannels({ channels: "telegram" })).toEqual([]);
    expect(resendChannels(null)).toEqual([]);
  });

  it("links to posts in public Telegram channels only", () => {
    expect(postLink("telegram", "@clicksp", 42n)).toBe("https://t.me/clicksp/42");
    expect(postLink("telegram", "-1001234567890", 42n)).toBeNull();
    expect(postLink("bale", "@clicksp", 42n)).toBeNull();
    expect(postLink("telegram", "@clicksp", null)).toBeNull();
  });
});

describe("post text", () => {
  it("Telegram: escapes the shop text, strikes the old price, links the product", () => {
    const text = telegramCaption(product, wording);
    expect(text).toBe(
      [
        "<b>لنت ترمز جلو &lt;هوندا&gt; &amp; CG</b>",
        "لنت با کیفیت (اصلی) برای *موتور* [125]",
        `قیمت: <s>۱۵۰٬۰۰۰ تومان</s> ۱۲۰٬۰۰۰ تومان\n<a href="${product.url}">مشاهده و خرید در فروشگاه</a>`,
      ].join("\n\n"),
    );
  });

  it("Bale: plain text with *bold* title and [text](link); formatting marks in shop text are taken out", () => {
    const text = baleCaption(product, wording);
    expect(text).toBe(
      ["*لنت ترمز جلو <هوندا> & CG*", "لنت با کیفیت (اصلی) برای موتور 125", `قیمت: ۱۲۰٬۰۰۰ تومان\nقیمت قبل: ۱۵۰٬۰۰۰ تومان\n[مشاهده و خرید در فروشگاه](${product.url})`].join("\n\n"),
    );
  });

  it("without a discount or description, shows just the title, price and link", () => {
    const plain = { ...product, compareAtPrice: null, shortDescription: null };
    expect(telegramCaption(plain, wording)).not.toContain("<s>");
    expect(baleCaption(plain, wording)).not.toContain("قیمت قبل");
    expect(baleCaption(plain, wording).split("\n\n")).toHaveLength(2);
  });

  it("shortens only the description to fit the 1024-character caption limit", () => {
    const long = { ...product, shortDescription: "قطعه اصلی ".repeat(300) };
    for (const text of [baleCaption(long, wording), telegramCaption(long, wording).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")]) {
      expect([...text].length).toBeLessThanOrEqual(1024);
      expect(text).toContain("…");
      expect(text).toContain("۱۲۰٬۰۰۰ تومان");
    }
  });

  it("shorten keeps short text and cuts long text at a word", () => {
    expect(shorten("abc", 10)).toBe("abc");
    expect(shorten("one two three four", 12)).toBe("one two…");
  });
});
