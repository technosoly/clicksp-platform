import { handleTorobProducts } from "@/modules/torob/api/products-route";

/** Torob Product API v3: live prices and stock, only for requests signed by Torob. */
export const dynamic = "force-dynamic";

export const POST = handleTorobProducts;
