import { describe, expect, it } from "vitest";
import { activeFilterCount, cleanAmount, NO_FILTERS, parseShopFilters, shopFiltersQuery } from "../domain/shop-filters";

const A = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const B = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";

describe("shop filters in the address", () => {
  it("reads sort, prices, brands, models and page; drops anything malformed", () => {
    expect(parseShopFilters({})).toEqual(NO_FILTERS);
    expect(parseShopFilters({ sort: "price_desc", min: "۱۲۰٬۰۰۰", max: "500000", brand: `${A},bad,${A}`, model: B, page: "۲" })).toEqual({
      sort: "price_desc",
      min: "120000",
      max: "500000",
      brands: [A],
      models: [B],
      page: 2,
    });
    expect(parseShopFilters({ sort: "DROP TABLE", min: "1e9", max: "-5", brand: "' OR 1=1 --", page: "9999" })).toEqual(NO_FILTERS);
  });

  it("swaps a reversed price range and round-trips through the query string", () => {
    const f = parseShopFilters({ min: "900", max: "100", brand: [A, B] });
    expect([f.min, f.max]).toEqual(["100", "900"]);
    expect(parseShopFilters(Object.fromEntries(new URLSearchParams(shopFiltersQuery(f))))).toEqual(f);
    expect(shopFiltersQuery(NO_FILTERS)).toBe("");
    expect(activeFilterCount(f)).toBe(4);
  });

  it("cleans typed amounts", () => {
    expect(cleanAmount("1,250,000")).toBe("1250000");
    expect(cleanAmount("۰۰۴۵")).toBe("45");
    expect(cleanAmount("12.5")).toBeNull();
    expect(cleanAmount("9".repeat(14))).toBeNull();
  });
});
