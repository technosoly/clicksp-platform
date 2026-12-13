import { describe, expect, it } from "vitest";
import { AWAIT_LIMIT_MS, editAction, postLink, resendChannels, shouldPost } from "../domain/channels";
import { balePost, shorten, telegramPost, type PostProduct } from "../domain/post-text";

const wording = { code: "کد کالا:", price: "قیمت:", priceBefore: "قیمت قبل:", link: "مشاهده و خرید در فروشگاه" };
const product: PostProduct = {
  title: "لنت ترمز جلو <هوندا> & CG",
  description: "لنت با کیفیت (اصلی) برای *موتور* [125]",
  code: "BP-125",
  prices: [{ name: "", price: "۱۲۰٬۰۰۰ تومان", compareAtPrice: "۱۵۰٬۰۰۰ تومان" }],
  url: "https://clicksp.ir/fa/p/%D9%84%D9%86%D8%AA",
};
const twoVersions: PostProduct = {
  ...product,
  prices: [
    { name: "CG 125 · مشکی", price: "۱۲۰٬۰۰۰ تومان", compareAtPrice: null },
    { name: "CG 150 · قرمز", price: "۱۴۰٬۰۰۰ تومان", compareAtPrice: "۱۶۰٬۰۰۰ تومان" },
  ],
};
const plainLength = (html: string) => [...html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"')].length;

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
  it("Telegram: title, product code, description, price and link in the caption; shop text escaped", () => {
    const { caption, rest } = telegramPost(product, wording);
    expect(rest).toBeNull();
    expect(caption).toBe(
      [
        "<b>لنت ترمز جلو &lt;هوندا&gt; &amp; CG</b>",
        "کد کالا: BP-125",
        "لنت با کیفیت (اصلی) برای *موتور* [125]",
        "قیمت: <s>۱۵۰٬۰۰۰ تومان</s> ۱۲۰٬۰۰۰ تومان",
        `<a href="${product.url}">مشاهده و خرید در فروشگاه</a>`,
      ].join("\n\n"),
    );
  });

  it("lists each version as 'name: price'", () => {
    const { caption } = telegramPost(twoVersions, wording);
    expect(caption).toContain("CG 125 · مشکی: ۱۲۰٬۰۰۰ تومان\nCG 150 · قرمز: <s>۱۶۰٬۰۰۰ تومان</s> ۱۴۰٬۰۰۰ تومان");
    expect(caption).not.toContain("قیمت:");
    expect(balePost(twoVersions, wording)).toContain("CG 150 · قرمز: ۱۴۰٬۰۰۰ تومان (قیمت قبل: ۱۶۰٬۰۰۰ تومان)");
  });

  it("Bale: one text with *bold* title and [text](link); formatting marks in shop text are taken out", () => {
    expect(balePost(product, wording)).toBe(
      ["*لنت ترمز جلو <هوندا> & CG*", "کد کالا: BP-125", "لنت با کیفیت (اصلی) برای موتور 125", "قیمت: ۱۲۰٬۰۰۰ تومان\nقیمت قبل: ۱۵۰٬۰۰۰ تومان", `[مشاهده و خرید در فروشگاه](${product.url})`].join("\n\n"),
    );
  });

  it("without a discount or description, shows just the title, code, price and link", () => {
    const plain = { ...product, prices: [{ name: "", price: "۱۲۰٬۰۰۰ تومان", compareAtPrice: null }], description: null };
    expect(telegramPost(plain, wording).caption).not.toContain("<s>");
    expect(balePost(plain, wording)).not.toContain("قیمت قبل");
    expect(balePost(plain, wording).split("\n\n")).toHaveLength(4);
  });

  it("a long description moves to the reply; the caption stays within 1024 characters with code, prices and link", () => {
    const long = { ...twoVersions, description: "قطعه اصلی ".repeat(300) };
    const { caption, rest } = telegramPost(long, wording);
    expect(plainLength(caption)).toBeLessThanOrEqual(1024);
    expect(caption).toContain("کد کالا: BP-125");
    expect(caption).toContain("CG 150 · قرمز");
    expect(caption).toContain("<a href=");
    expect(rest).toContain("قطعه اصلی");
    const bale = balePost({ ...long, description: "قطعه اصلی ".repeat(600) }, wording);
    expect([...bale].length).toBeLessThanOrEqual(4096);
    expect(bale).toContain("…");
    expect(bale).toContain("۱۴۰٬۰۰۰ تومان");
  });

  it("very many versions: the caption keeps title, code and link; the prices go to the reply", () => {
    const many = { ...product, prices: Array.from({ length: 40 }, (_, i) => ({ name: `نسخه شماره ${i} با رنگ و مدل`, price: "۱۲۰٬۰۰۰ تومان", compareAtPrice: null })) };
    const { caption, rest } = telegramPost(many, wording);
    expect(plainLength(caption)).toBeLessThanOrEqual(1024);
    expect(caption).toContain("کد کالا");
    expect(rest).toContain("نسخه شماره 39");
  });

  it("shorten keeps short text and cuts long text at a word", () => {
    expect(shorten("abc", 10)).toBe("abc");
    expect(shorten("one two three four", 12)).toBe("one two…");
  });
});

describe("editAction (keeping a post in step with the product)", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  const post = { status: "sent" as const, messageId: 70n, contentHash: "a".repeat(64), awaitingSince: null };
  it("edits a post that shows an older text, and leaves one that is up to date", () => {
    expect(editAction(post, "b".repeat(64), now)).toBe("edit");
    expect(editAction(post, "a".repeat(64), now)).toBe("skip");
    expect(editAction({ ...post, contentHash: null }, "a".repeat(64), now)).toBe("edit");
  });
  it("skips missing and failed posts; waits for a GitHub run, but not forever", () => {
    expect(editAction(null, "b".repeat(64), now)).toBe("skip");
    expect(editAction({ ...post, status: "failed" }, "b".repeat(64), now)).toBe("skip");
    const relayed = { ...post, status: "relayed" as const, messageId: null, awaitingSince: new Date(now.getTime() - 60_000) };
    expect(editAction(relayed, "b".repeat(64), now)).toBe("wait");
    expect(editAction({ ...relayed, awaitingSince: new Date(now.getTime() - AWAIT_LIMIT_MS - 1) }, "b".repeat(64), now)).toBe("skip");
  });
});
