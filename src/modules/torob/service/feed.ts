import "server-only";
import { createTranslator } from "next-intl";
import { priceFeedBySkus, priceFeedBySlugs, priceFeedCount, priceFeedPage, type FeedItem, type FeedOrder } from "@/modules/catalog/service/price-feed";
import { sellableQuantities } from "@/modules/inventory/service/stock";
import faMessages from "../../../../messages/fa.json";
import { toTorobProduct, type TorobLabels, type TorobProduct } from "../domain/product";
import { slugFromProductUrl, TOROB_PAGE_SIZE, type TorobRequest, type TorobSort } from "../domain/request";

/**
 * Answers Torob's Product API v3 with live prices and stock from the
 * database. Torob is checked by the route (signed token) before this runs;
 * the answer holds only what any visitor of the shop can see, and only
 * "can be bought now" from stock, never how many.
 */

export interface TorobResponse {
  api_version: "torob_api_v3";
  current_page?: number;
  total: number | null;
  max_pages: number | null;
  next_cursor?: string | null;
  products: TorobProduct[];
}

const t = createTranslator({ locale: "fa", messages: faMessages, namespace: "Torob" });
const labels: TorobLabels = {
  sku: t("sku"),
  brand: t("brand"),
  partNumber: t("partNumber"),
  model: t("model"),
  color: t("color"),
  warranty: (months) => t("warranty", { months }),
};

const ORDER: Record<TorobSort, FeedOrder> = { date_added_desc: "added", date_updated_desc: "updated", product_id_desc: "id" };

async function products(items: readonly FeedItem[], baseUrl: string): Promise<TorobProduct[]> {
  // sellableQuantities reads at most 200 versions; a Torob answer holds at most 100 (lookups are capped too).
  const shown = items.slice(0, 200);
  const stock = await sellableQuantities(shown.map((i) => i.variantId));
  return shown.map((item) => toTorobProduct(item, { available: (stock.get(item.variantId) ?? 0) > 0, baseUrl, labels }));
}

export async function answerTorob(request: TorobRequest, baseUrl: string): Promise<TorobResponse> {
  switch (request.kind) {
    case "uniques":
    case "urls": {
      const host = new URL(baseUrl).host;
      const items =
        request.kind === "uniques"
          ? await priceFeedBySkus(request.uniques)
          : await priceFeedBySlugs(request.urls.map((u) => slugFromProductUrl(u, host)).filter((s): s is string => s !== null));
      const list = await products(items, baseUrl);
      return { api_version: "torob_api_v3", current_page: 1, total: list.length, max_pages: 1, products: list };
    }
    case "page": {
      const total = await priceFeedCount();
      const maxPages = Math.max(1, Math.ceil(total / TOROB_PAGE_SIZE));
      const items = request.page > maxPages ? [] : (await priceFeedPage({ order: ORDER[request.sort], skip: (request.page - 1) * TOROB_PAGE_SIZE, take: TOROB_PAGE_SIZE })).items;
      return { api_version: "torob_api_v3", current_page: request.page, total, max_pages: maxPages, products: await products(items, baseUrl) };
    }
    case "cursor": {
      const page = await priceFeedPage({ order: "id", skip: 0, take: TOROB_PAGE_SIZE, before: request.cursor });
      return {
        api_version: "torob_api_v3",
        total: null,
        max_pages: null,
        next_cursor: page.read === TOROB_PAGE_SIZE ? page.lastId : null,
        products: await products(page.items, baseUrl),
      };
    }
  }
}
