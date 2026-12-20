import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FeedItem } from "@/modules/catalog/service/price-feed";
import { toTorobProduct, type TorobLabels } from "../domain/product";
import { parseTorobRequest, slugFromProductUrl } from "../domain/request";
import { checkTorobToken, torobPublicKey } from "../domain/token";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
function jwt(privateKey: KeyObject, payload: Record<string, unknown>, header: Record<string, unknown> = { alg: "EdDSA", typ: "JWT", v: 1 }) {
  const head = `${b64(header)}.${b64(payload)}`;
  return `${head}.${sign(null, Buffer.from(head), privateKey).toString("base64url")}`;
}

describe("Torob token", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const other = generateKeyPairSync("ed25519");
  const now = new Date("2026-12-20T12:00:00Z");
  const sec = now.getTime() / 1000;
  const check = (token: string | null, audience = "clicksp.ir", version: string | null = "1") => checkTorobToken({ token, version, audience, now, key: publicKey });

  it("accepts a token signed by the key, in time, for this host", () => {
    expect(check(jwt(privateKey, { aud: "clicksp.ir", exp: sec + 60, nbf: sec - 60 }))).toEqual({ ok: true });
  });

  it("refuses everything else", () => {
    expect(check(null)).toEqual({ ok: false, reason: "missing" });
    expect(check(jwt(privateKey, { aud: "clicksp.ir", exp: sec + 60 }), "clicksp.ir", "2")).toEqual({ ok: false, reason: "version" });
    expect(check("a.b")).toEqual({ ok: false, reason: "malformed" });
    expect(check(jwt(other.privateKey, { aud: "clicksp.ir", exp: sec + 60 }))).toEqual({ ok: false, reason: "signature" });
    expect(check(jwt(privateKey, { aud: "clicksp.ir", exp: sec + 60 }, { alg: "none" }))).toEqual({ ok: false, reason: "algorithm" });
    expect(check(jwt(privateKey, { aud: "clicksp.ir", exp: sec - 1 }))).toEqual({ ok: false, reason: "expired" });
    expect(check(jwt(privateKey, { aud: "clicksp.ir" }))).toEqual({ ok: false, reason: "expired" });
    expect(check(jwt(privateKey, { aud: "clicksp.ir", exp: sec + 60, nbf: sec + 30 }))).toEqual({ ok: false, reason: "not_yet_valid" });
    expect(check(jwt(privateKey, { aud: "other-shop.ir", exp: sec + 60 }))).toEqual({ ok: false, reason: "audience" });
  });

  it("a tampered payload fails the signature", () => {
    const token = jwt(privateKey, { aud: "other-shop.ir", exp: sec + 60 });
    const [h, , s] = token.split(".");
    expect(check(`${h}.${b64({ aud: "clicksp.ir", exp: sec + 60 })}.${s}`)).toEqual({ ok: false, reason: "signature" });
  });

  it("loads Torob's published key", () => {
    expect(torobPublicKey().asymmetricKeyType).toBe("ed25519");
    expect(checkTorobToken({ token: jwt(privateKey, { aud: "clicksp.ir", exp: sec + 60 }), version: "1", audience: "clicksp.ir", now })).toEqual({ ok: false, reason: "signature" });
  });
});

describe("Torob request body", () => {
  it("reads the four forms", () => {
    expect(parseTorobRequest({ page_urls: ["https://clicksp.ir/fa/p/x"] })).toEqual({ ok: true, request: { kind: "urls", urls: ["https://clicksp.ir/fa/p/x"] } });
    expect(parseTorobRequest({ page_uniques: ["AB-12"] })).toEqual({ ok: true, request: { kind: "uniques", uniques: ["AB-12"] } });
    expect(parseTorobRequest({ page: 2, sort: "date_added_desc" })).toEqual({ ok: true, request: { kind: "page", page: 2, sort: "date_added_desc" } });
    expect(parseTorobRequest({ sort: "product_id_desc" })).toEqual({ ok: true, request: { kind: "cursor", cursor: null } });
    const id = "0193a4b2-0000-7000-8000-000000000001";
    expect(parseTorobRequest({ sort: "product_id_desc", cursor: id })).toEqual({ ok: true, request: { kind: "cursor", cursor: id } });
  });

  it("refuses empty or invalid bodies without defaults", () => {
    expect(parseTorobRequest({})).toMatchObject({ ok: false });
    expect(parseTorobRequest(null)).toMatchObject({ ok: false });
    expect(parseTorobRequest({ page: 1 })).toEqual({ ok: false, error: "sort parameter is not provided" });
    expect(parseTorobRequest({ sort: "date_added_desc" })).toEqual({ ok: false, error: "page parameter is not provided" });
    expect(parseTorobRequest({ page: 0, sort: "date_added_desc" })).toMatchObject({ ok: false });
    expect(parseTorobRequest({ page: 1, sort: "price" })).toMatchObject({ ok: false });
    expect(parseTorobRequest({ page_uniques: [] })).toMatchObject({ ok: false });
    expect(parseTorobRequest({ sort: "date_added_desc", cursor: "x" })).toMatchObject({ ok: false });
    expect(parseTorobRequest({ sort: "product_id_desc", cursor: "0193a4b2-0000-7000-8000-000000000001", page: 1 })).toMatchObject({ ok: false });
  });

  it("finds the slug in our product addresses only", () => {
    expect(slugFromProductUrl("https://clicksp.ir/fa/p/%D9%84%D9%86%D8%AA-%D8%AA%D8%B1%D9%85%D8%B2/?utm_source=torob", "clicksp.ir")).toBe("لنت-ترمز");
    expect(slugFromProductUrl("https://www.clicksp.ir/en/p/brake-pad", "clicksp.ir")).toBe("brake-pad");
    expect(slugFromProductUrl("https://other.ir/fa/p/x", "clicksp.ir")).toBeNull();
    expect(slugFromProductUrl("https://clicksp.ir/fa/c/x", "clicksp.ir")).toBeNull();
    expect(slugFromProductUrl("not a url", "clicksp.ir")).toBeNull();
  });
});

describe("Torob product entry", () => {
  const labels: TorobLabels = { sku: "کد کالا", brand: "برند", partNumber: "شماره فنی", model: "مدل", color: "رنگ", warranty: (m) => `گارانتی ${m} ماهه` };
  const item: FeedItem = {
    variantId: "v1",
    productId: "p1",
    sku: "cl-00123",
    title: { fa: "لنت ترمز", en: "Brake pad" },
    modelName: null,
    colorName: "مشکی",
    slug: "لنت-ترمز",
    price: 1_234_565n,
    compareAtPrice: 1_500_000n,
    category: "ترمز",
    brand: null,
    warrantyMonths: 6,
    shortDescription: "مناسب",
    imageKeys: ["img/2026/11/0193a4b2-0000-7000-8000-000000000001/1200.webp"],
    partNumbers: ["45105-KWB"],
    addedAt: new Date("2026-11-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
  };

  it("uses the product code exactly as entered and whole Toman rounded up", () => {
    const p = toTorobProduct(item, { available: true, baseUrl: "https://clicksp.ir/", labels });
    expect(p.page_unique).toBe("cl-00123");
    expect(p.product_group_id).toBe("p1");
    expect(p.current_price).toBe(123_457);
    expect(p.old_price).toBe(150_000);
    expect(p.availability).toBe(true);
    expect(p.title).toBe("لنت ترمز مشکی");
    expect(p.page_url).toBe(`https://clicksp.ir/fa/p/${encodeURIComponent("لنت-ترمز")}`);
    expect(p.image_links).toEqual(["https://clicksp.ir/media/img/2026/11/0193a4b2-0000-7000-8000-000000000001/1200.webp"]);
    expect(p.spec).toEqual({ "کد کالا": "cl-00123", "شماره فنی": "45105-KWB", "رنگ": "مشکی" });
    expect(p.guarantee).toBe("گارانتی 6 ماهه");
    expect(p.date_added).toBe("2026-11-01T10:00:00.000Z");
  });

  it("sends price 0 and no old price when it can't be bought", () => {
    const p = toTorobProduct(item, { available: false, baseUrl: "https://clicksp.ir", labels });
    expect(p).toMatchObject({ current_price: 0, availability: false, page_unique: "cl-00123" });
    expect(p.old_price).toBeUndefined();
  });
});
