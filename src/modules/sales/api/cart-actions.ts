"use server";

import { refresh } from "next/cache";
import { logger } from "@/lib/logger";
import type { ServerCart } from "../domain/cart-quantities";
import { addToCart, cartNumbers, updateCartLine, viewCart } from "../service/cart";
import { setCartToken } from "./cart-cookie";
import { cartOwner } from "./cart-owner";

export interface CartActionState {
  ok?: boolean;
  /** Translation key under Cart.errors. */
  error?: string;
}

const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

export async function addToCartAction(_prev: CartActionState, form: FormData): Promise<CartActionState> {
  try {
    const result = await addToCart(await cartOwner(true), { variantId: field(form, "variantId"), quantity: field(form, "quantity") || "1" });
    if (result.status !== "ok") return { error: result.error };
    if (result.newGuestToken) await setCartToken(result.newGuestToken);
    refresh();
    return { ok: true };
  } catch (error) {
    logger.error("Add to cart failed", { error: String(error) });
    return { error: "unexpected" };
  }
}

export type CartQuantityResult = { ok: true; cart: ServerCart } | { ok: false; /** Translation key under Cart.errors. */ error: string; cart: ServerCart | null };

/**
 * Sets one line's quantity (1 or more) for the + and − buttons and answers
 * with the cart's fresh numbers. It does not re-render the page: the browser
 * already shows the new totals and only reconciles them with this answer.
 * The owner comes from cookies; prices, limits and stock are read again here.
 */
export async function setCartQuantityAction(variantId: unknown, quantity: unknown): Promise<CartQuantityResult> {
  try {
    const owner = await cartOwner(true);
    const wanted = typeof quantity === "number" ? quantity : Number.NaN;
    const result = Number.isSafeInteger(wanted) && wanted >= 1 ? await updateCartLine(owner, { variantId, quantity: wanted }) : ({ status: "invalid", error: "invalid_input" } as const);
    // Only numbers go back, so the catalogue language does not matter here.
    const cart = cartNumbers(await viewCart(owner, "fa"));
    return result.status === "ok" ? { ok: true, cart } : { ok: false, error: result.error, cart };
  } catch (error) {
    logger.error("Cart quantity update failed", { error: String(error) });
    return { ok: false, error: "unexpected", cart: null };
  }
}

/** Plain form action for the cart (works without JavaScript); removing a line uses it too. */
export async function updateCartLineAction(form: FormData): Promise<void> {
  const intent = form.get("intent");
  const quantity = intent === "remove" ? "0" : intent === "update" ? field(form, "typedQuantity") : field(form, "quantity");
  try {
    await updateCartLine(await cartOwner(true), { variantId: field(form, "variantId"), quantity });
  } catch (error) {
    logger.error("Cart update failed", { error: String(error) });
  }
  refresh();
}
