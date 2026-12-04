import { afterAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { createCategory, deleteCategory, updateCategory } from "@/modules/catalog/service/categories";
import { createSubcategory, deleteSubcategory, listSubcategoriesForAdmin, subcategoryOptions, updateSubcategory } from "@/modules/catalog/service/subcategories";
import { AuthzError } from "@/modules/rbac/service/authorize";
import { addIdentifier, createProduct, setProductStatus, updateProduct } from "@/modules/catalog/service/products";
import { categoryPage, productCardsByIds, productPage, searchShop, shopFacets, shopFiltered, shopHome } from "@/modules/catalog/service/storefront";
import { createWarehouse, getWarehouseForAdmin } from "@/modules/inventory/service/warehouses";
import { recordMovement, shopAvailability } from "@/modules/inventory/service/stock";
import type { Actor } from "@/modules/rbac/domain/actor";
import { sitemapUrls } from "@/modules/content/service/sitemap";
import { actorFor, q, testNames } from "./admin-actors";
import { uid } from "./helpers";

afterAll(async () => {
  await prisma().$disconnect();
});

const ok = <T extends { status: string }>(result: T): Extract<T, { status: "ok" }> => {
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return result as Extract<T, { status: "ok" }>;
};

const categoryInput = (parentId = "") => ({ ...testNames("دسته"), parentId, isVehicleSystem: false, isActive: true, sortOrder: "0" });

async function product(actor: Actor, categoryId: string, title: string, publish = true, price = "250000") {
  const created = ok(
    await createProduct(actor, {
      faTitle: title,
      faSlug: "",
      faShort: "",
      enTitle: `TEST part ${uid()}`,
      enSlug: "",
      enShort: "",
      primaryCategoryId: categoryId,
      categoryIds: [],
      warrantyMonths: "6",
      sku: `SHOP-${uid()}`,
      price,
      compareAtPrice: "",
    }),
  );
  if (publish) ok(await setProductStatus(actor, created.id, "active"));
  const [row] = await q<{ fa: string; en: string; variant: string; sku: string }>(
    `SELECT (SELECT slug FROM product_translations WHERE product_id = $1 AND locale = 'fa') AS fa,
            (SELECT slug FROM product_translations WHERE product_id = $1 AND locale = 'en') AS en,
            v.id AS variant, v.sku
       FROM product_variants v WHERE v.product_id = $1`,
    [created.id],
  );
  return { id: created.id, slugFa: row!.fa, slugEn: row!.en, variantId: row!.variant, sku: row!.sku };
}

const source = { type: "oem_catalog", title: "TEST catalogue", reference: "", url: "" };

describe("storefront catalog", () => {
  it("shows only published products, in their category tree, with a locale fallback", async () => {
    const ba = await actorFor("business_admin");
    const parent = ok(await createCategory(ba, categoryInput()));
    const child = ok(await createCategory(ba, categoryInput(parent.id)));
    const published = await product(ba, child.id, `TEST لنت ترمز ${uid()}`);
    const draft = await product(ba, child.id, `TEST پیش‌نویس ${uid()}`, false);

    const [parentSlug] = await q<{ slug: string }>("SELECT slug FROM category_translations WHERE category_id = $1 AND locale = 'fa'", [parent.id]);
    const page = await categoryPage("fa", parentSlug!.slug, 1);
    expect(page?.children.map((c) => c.id)).toEqual([child.id]);
    expect(page?.products.map((p) => p.id)).toEqual([published.id]);
    expect(page?.products[0]).toMatchObject({ price: 250000n * 10n, sku: published.sku });

    expect(await productPage("fa", draft.slugFa)).toBeNull();
    const shown = await productPage("en", published.slugFa);
    // A Persian slug under /en still finds the product and links its English slug.
    expect(shown).toMatchObject({ id: published.id, slug: published.slugEn, warrantyMonths: 6 });
    expect(shown?.alternates).toEqual({ fa: published.slugFa, en: published.slugEn });
    expect(shown?.images).toEqual([]);

    const home = await shopHome("fa");
    expect(home.latest.some((p) => p.id === published.id)).toBe(true);
    expect(home.latest.some((p) => p.id === draft.id)).toBe(false);

    // A switched-off category disappears, and so does its page.
    ok(await updateCategory(ba, child.id, { ...categoryInput(parent.id), isActive: false }));
    const [childSlug] = await q<{ slug: string }>("SELECT slug FROM category_translations WHERE category_id = $1 AND locale = 'fa'", [child.id]);
    expect(await categoryPage("fa", childSlug!.slug, 1)).toBeNull();
  });

  it("hides a category whose parent is switched off, and a switched-off variant's SKU", async () => {
    const ba = await actorFor("business_admin");
    const parent = ok(await createCategory(ba, categoryInput()));
    const child = ok(await createCategory(ba, categoryInput(parent.id)));
    const p = await product(ba, child.id, `TEST زیرشاخه ${uid()}`);
    const [childSlug] = await q<{ slug: string }>("SELECT slug FROM category_translations WHERE category_id = $1 AND locale = 'fa'", [child.id]);
    expect((await categoryPage("fa", childSlug!.slug, 1))?.id).toBe(child.id);
    expect((await productPage("fa", p.slugFa))?.category).not.toBeNull();

    ok(await updateCategory(ba, parent.id, { ...categoryInput(), isActive: false }));
    expect(await categoryPage("fa", childSlug!.slug, 1)).toBeNull();
    expect((await productPage("fa", p.slugFa))?.category).toBeNull();

    // A second, switched-off variant: its SKU finds nothing.
    const hiddenSku = `HID-${uid()}`;
    await q(
      "INSERT INTO product_variants (product_id, sku, sku_normalized, is_default, is_active, price) VALUES ($1, $2::text, upper(replace($2::text, '-', '')), false, false, 1000)",
      [p.id, hiddenSku],
    );
    expect((await searchShop("fa", hiddenSku, 1)).total).toBe(0);
    await q("UPDATE product_variants SET is_active = true WHERE sku = $1", [hiddenSku]);
    expect((await searchShop("fa", hiddenSku, 1)).products.map((x) => x.id)).toEqual([p.id]);
  });

  it("finds parts by title, SKU or part number, whatever the separators and digits", async () => {
    const ba = await actorFor("business_admin");
    const category = ok(await createCategory(ba, categoryInput()));
    const word = `زنجیرک${uid().toLowerCase()}`;
    const p = await product(ba, category.id, `TEST ${word} موتور`);
    const oem = `${Math.floor(Math.random() * 1e6)}-KPH-${uid()}`;
    ok(await addIdentifier(ba, p.id, { type: "oem", value: oem }));
    const draft = await product(ba, category.id, `TEST ${word} پیش‌نویس`, false);

    const byTitle = await searchShop("fa", word, 1);
    expect(byTitle.products.map((x) => x.id)).toEqual([p.id]);
    expect((await searchShop("fa", p.sku.toLowerCase(), 1)).products.map((x) => x.id)).toEqual([p.id]);
    const spaced = oem.replace(/-/g, " ").replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);
    expect((await searchShop("fa", spaced, 1)).products.map((x) => x.id)).toEqual([p.id]);
    expect((await searchShop("fa", "x", 1)).total).toBe(0);
    expect((await searchShop("fa", word, 1)).products.some((x) => x.id === draft.id)).toBe(false);
    const shown = await productPage("fa", p.slugFa);
    expect(shown?.identifiers.map((i) => i.type)).toEqual(["oem"]);
  });

  it("says in stock, low or out from sellable stock only", async () => {
    const ba = await actorFor("business_admin");
    const category = ok(await createCategory(ba, categoryInput()));
    const p = await product(ba, category.id, `TEST موجودی ${uid()}`);
    const w = ok(await createWarehouse(ba, { code: `s-${uid()}`, name: "TEST", city: "", address: "", phone: "", priority: "", isActive: true }));
    const location = (await getWarehouseForAdmin(ba, w.id))!.locations[0]!.id;
    expect((await shopAvailability([p.variantId])).get(p.variantId)).toBe("out");
    ok(await recordMovement(ba, p.id, { kind: "receive", variantId: p.variantId, locationId: location, quantity: "2", reference: "", reason: "", adjustmentReason: "" }));
    expect((await shopAvailability([p.variantId])).get(p.variantId)).toBe("low");
    ok(await recordMovement(ba, p.id, { kind: "receive", variantId: p.variantId, locationId: location, quantity: "10", reference: "", reason: "", adjustmentReason: "" }));
    expect((await shopAvailability([p.variantId])).get(p.variantId)).toBe("in_stock");
  });
});

describe("shop filters", () => {
  it("filters by price range and the brand / model sub-categories, sorts by price, and pages", async () => {
    const ba = await actorFor("business_admin");
    const main = ok(await createCategory(ba, categoryInput()));
    const sub = (kind: "brand" | "model", fa: string) => createSubcategory(ba, { kind, faName: fa, enName: "", isActive: true, sortOrder: "0" });
    const honda = ok(await sub("brand", `TEST هوندا ${uid()}`));
    const yamaha = ok(await sub("brand", `TEST یاماها ${uid()}`));
    const adv = ok(await sub("model", `TEST ADV ${uid()}`));
    const unused = ok(await sub("brand", `TEST بی‌محصول ${uid()}`));
    const tagged = async (title: string, price: string, subs: string[]) => {
      const p = await product(ba, main.id, title, true, price);
      ok(await updateProduct(ba, p.id, { faTitle: title, enTitle: `TEST ${uid()}`, primaryCategoryId: main.id, categoryIds: [main.id], subcategoryIds: subs }));
      return p;
    };
    const cheap = await tagged(`TEST ارزان ${uid()}`, "100000", [honda.id]);
    const mid = await tagged(`TEST متوسط ${uid()}`, "200000", [honda.id, adv.id]);
    const dear = await tagged(`TEST گران ${uid()}`, "300000", [yamaha.id, adv.id]);

    const facets = await shopFacets("fa");
    expect(facets.brands.map((b) => b.id)).toEqual(expect.arrayContaining([honda.id, yamaha.id]));
    expect(facets.models.map((m) => m.id)).toContain(adv.id);
    // Only brands that published products carry are offered.
    expect(facets.brands.map((b) => b.id)).not.toContain(unused.id);
    // Brand and model never come from the main categories.
    expect(facets.brands.map((b) => b.id)).not.toContain(main.id);
    expect(facets.priceRange).not.toBeNull();

    const base = { minPrice: null, maxPrice: null, brands: [] as string[], models: [] as string[], sort: "newest" as const, page: 1 };
    const byBrand = await shopFiltered("fa", facets, { ...base, brands: [honda.id], sort: "price_desc" });
    expect(byBrand.products.map((p) => p.id)).toEqual([mid.id, cheap.id]);
    expect(byBrand.total).toBe(2);
    const asc = await shopFiltered("fa", facets, { ...base, brands: [honda.id], sort: "price_asc" });
    expect(asc.products.map((p) => p.id)).toEqual([cheap.id, mid.id]);
    // Several brands: any of them.
    expect((await shopFiltered("fa", facets, { ...base, brands: [honda.id, yamaha.id] })).total).toBe(3);
    // Brand and model together: a product must match both.
    expect((await shopFiltered("fa", facets, { ...base, brands: [honda.id], models: [adv.id] })).products.map((p) => p.id)).toEqual([mid.id]);
    // Price range in Rial (prices were typed in Toman).
    const ranged = await shopFiltered("fa", facets, { ...base, models: [adv.id], minPrice: 2_500_000n, maxPrice: 3_000_000n });
    expect(ranged.products.map((p) => p.id)).toEqual([dear.id]);
    expect((await shopFiltered("fa", facets, { ...base, models: [adv.id], maxPrice: 1_999_999n })).total).toBe(0);
    // An id the panel doesn't offer is ignored, not trusted.
    const ignored = await shopFiltered("fa", facets, { ...base, brands: [main.id] });
    expect(ignored.total).toBeGreaterThanOrEqual(3);
    // Past the last page: no rows, the total still right.
    const far = await shopFiltered("fa", facets, { ...base, brands: [honda.id], page: 50 });
    expect(far.products).toEqual([]);
    expect(far.total).toBe(2);

    // A save without the brand/model boxes keeps the tags; deleting a brand removes only the tag.
    ok(await updateProduct(ba, cheap.id, { faTitle: `TEST ارزان ${uid()}`, primaryCategoryId: main.id, categoryIds: [main.id] }));
    expect(await q(`SELECT 1 FROM product_subcategories WHERE product_id = $1`, [cheap.id])).toHaveLength(1);
    ok(await deleteSubcategory(ba, honda.id));
    expect(await q(`SELECT 1 FROM product_subcategories WHERE product_id = $1`, [cheap.id])).toHaveLength(0);
    expect(await q(`SELECT 1 FROM products WHERE id = $1 AND status = 'active'`, [cheap.id])).toHaveLength(1);
    const after = await shopFacets("fa");
    expect(after.brands.map((b) => b.id)).not.toContain(honda.id);
  });
});

describe("sub-categories and deleting categories", () => {
  it("lets unscoped category managers add, rename and delete brands and models, refuses duplicates, and denies Store Staff", async () => {
    const ba = await actorFor("business_admin");
    const sa = await actorFor("super_admin");
    const root = ok(await createCategory(ba, categoryInput()));
    const staff = await actorFor("store_staff", [root.id]);
    const name = `TEST هوندا ${uid()}`;
    const created = ok(await createSubcategory(sa, { kind: "brand", faName: name, enName: "Honda", isActive: true, sortOrder: "1" }));
    expect(await createSubcategory(ba, { kind: "brand", faName: ` ${name} `, enName: "", isActive: true, sortOrder: "0" })).toEqual({ status: "taken" });
    // The same name as a model is fine: the lists are separate.
    ok(await createSubcategory(ba, { kind: "model", faName: name, enName: "", isActive: true, sortOrder: "0" }));
    expect(await createSubcategory(ba, { kind: "other" as "brand", faName: "x", enName: "", isActive: true, sortOrder: "0" })).toMatchObject({ status: "invalid" });
    ok(await updateSubcategory(ba, created.id, { faName: `${name} ۲`, enName: "", isActive: false, sortOrder: "3" }));
    const rows = await listSubcategoriesForAdmin(ba);
    expect(rows.find((r) => r.id === created.id)).toMatchObject({ kind: "brand", isActive: false, sortOrder: 3, names: { fa: { name: `${name} ۲` } } });

    await expect(createSubcategory(staff, { kind: "brand", faName: `TEST ${uid()}`, enName: "", isActive: true, sortOrder: "0" })).rejects.toBeInstanceOf(AuthzError);
    await expect(updateSubcategory(staff, created.id, { faName: "x", enName: "", isActive: true, sortOrder: "0" })).rejects.toBeInstanceOf(AuthzError);
    await expect(deleteSubcategory(staff, created.id)).rejects.toBeInstanceOf(AuthzError);
    await expect(listSubcategoriesForAdmin(staff)).rejects.toBeInstanceOf(AuthzError);
    // Staff still see the list on the product form, to tick brands and models.
    expect((await subcategoryOptions(staff, "product.update")).map((r) => r.id)).toContain(created.id);

    ok(await deleteSubcategory(ba, created.id));
    expect(await deleteSubcategory(ba, created.id)).toEqual({ status: "not_found" });
    const [audit] = await q<{ n: string }>(`SELECT count(*) AS n FROM audit_logs WHERE entity_id = $1 AND action LIKE 'subcategory.%'`, [created.id]);
    expect(Number(audit!.n)).toBe(3);
  });

  it("deletes a category only without sub-categories, asks before taking products out, keeps the products, and denies Store Staff", async () => {
    const ba = await actorFor("business_admin");
    const keep = ok(await createCategory(ba, categoryInput()));
    const doomed = ok(await createCategory(ba, categoryInput()));
    const child = ok(await createCategory(ba, categoryInput(doomed.id)));
    const staff = await actorFor("store_staff", [doomed.id]);
    const p = await product(ba, doomed.id, `TEST حذف دسته ${uid()}`);
    ok(await updateProduct(ba, p.id, { faTitle: `TEST حذف دسته ${uid()}`, primaryCategoryId: doomed.id, categoryIds: [doomed.id, keep.id] }));

    await expect(deleteCategory(staff, doomed.id, { detachProducts: true })).rejects.toBeInstanceOf(AuthzError);
    expect(await deleteCategory(ba, doomed.id, { detachProducts: true })).toEqual({ status: "invalid", field: "category_has_children" });
    ok(await deleteCategory(ba, child.id, { detachProducts: false }));
    expect(await deleteCategory(ba, doomed.id, { detachProducts: false })).toEqual({ status: "has_products", count: 1 });
    ok(await deleteCategory(ba, doomed.id, { detachProducts: true }));

    const [row] = await q<{ primary: string | null; status: string }>(`SELECT primary_category_id AS primary, status FROM products WHERE id = $1`, [p.id]);
    expect(row).toEqual({ primary: keep.id, status: "active" });
    expect(await q(`SELECT 1 FROM categories WHERE id = $1`, [doomed.id])).toHaveLength(0);
    // The staff scope on the deleted category is gone with it (less access, never more).
    expect(await q(`SELECT 1 FROM user_role_scopes WHERE category_id = $1`, [doomed.id])).toHaveLength(0);
    const [audit] = await q<{ before: { productIds: string[] } }>(`SELECT before FROM audit_logs WHERE entity_id = $1 AND action = 'category.deleted'`, [doomed.id]);
    expect(audit!.before.productIds).toEqual([p.id]);
  });
});

describe("sitemap", () => {
  it("lists published products and shown categories only, and nothing behind a sign-in", async () => {
    const ba = await actorFor("business_admin");
    const parent = ok(await createCategory(ba, categoryInput()));
    const child = ok(await createCategory(ba, categoryInput(parent.id)));
    const shown = await product(ba, child.id, `TEST نقشه ${uid()}`);
    const draft = await product(ba, child.id, `TEST پیش‌نویس ${uid()}`, false);
    const slug = async (id: string) => (await q<{ slug: string }>("SELECT slug FROM category_translations WHERE category_id = $1 AND locale = 'fa'", [id]))[0]!.slug;
    const loc = (path: string) => `https://example.ir/fa${encodeURI(path)}`;

    let urls = (await sitemapUrls("https://example.ir/")).map((u) => u.url);
    expect(urls).toContain("https://example.ir/fa");
    expect(urls).toContain(loc(`/c/${await slug(child.id)}`));
    expect(urls).toContain(loc(`/p/${shown.slugFa}`));
    expect(urls).toContain(`https://example.ir/en/p/${shown.slugEn}`);
    expect(urls).not.toContain(loc(`/p/${draft.slugFa}`));
    expect(urls.some((u) => /\/(admin|account|cart|checkout|preview)(\/|$)/.test(u))).toBe(false);

    // A parent switched off hides its active child too, as the shop does.
    ok(await updateCategory(ba, parent.id, { ...categoryInput(), isActive: false }));
    urls = (await sitemapUrls("https://example.ir")).map((u) => u.url);
    expect(urls).not.toContain(loc(`/c/${await slug(child.id)}`));
    expect(urls).not.toContain(loc(`/c/${await slug(parent.id)}`));
  });
});
