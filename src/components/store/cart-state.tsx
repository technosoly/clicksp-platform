"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DisplayUnit } from "@/lib/money";
import { setCartQuantityAction, type CartQuantityResult } from "@/modules/sales/api/cart-actions";
import { fromServer, withQuantity, type CartLineState, type CartState, type ServerCart } from "@/modules/sales/domain/cart-quantities";

/** Wait this long after the last press before saving, so fast presses become one request. */
const SAVE_DELAY_MS = 350;

interface CartApi {
  cart: CartState;
  locale: "fa" | "en";
  unit: DisplayUnit;
  /** Translation key under Cart.errors for a line whose last save failed. */
  errors: Readonly<Record<string, string>>;
  /** Lines with a change not yet confirmed by the server. */
  saving: ReadonlySet<string>;
  setQuantity: (variantId: string, quantity: number) => void;
  /** Saves every waiting change now; resolves when the server has them all. */
  flush: () => Promise<void>;
}

const CartContext = createContext<CartApi | null>(null);

/**
 * The cart's numbers in the browser, shared by the cart drawer and the cart
 * page. A press of + or − changes the quantity, line total and subtotal at
 * once; the change is saved a moment later in one small request that returns
 * only the cart's numbers (no page re-render). The server's answer is the
 * truth: a refused or failed save puts the line back to the server's quantity
 * and shows why. When the page is rendered again (after adding or removing a
 * part) the fresh server cart replaces this state, unless a save is waiting.
 */
export function CartStateProvider({ initial, locale, unit, children }: { initial: ServerCart; locale: "fa" | "en"; unit: DisplayUnit; children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(() => fromServer(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const cartRef = useRef(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  /** The server's last answer. */
  const confirmed = useRef<ServerCart>(initial);
  /** Quantities chosen but not yet confirmed, per line. */
  const unsaved = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inFlight = useRef(new Map<string, Promise<void>>());

  const markSaving = useCallback(() => setSaving(new Set([...unsaved.current.keys(), ...inFlight.current.keys()])), []);

  // A fresh render of the page brings the server's cart: take it when nothing is waiting.
  useEffect(() => {
    confirmed.current = initial;
    if (unsaved.current.size === 0 && inFlight.current.size === 0) setCart((before) => fromServer(initial, before));
  }, [initial]);

  /** `save`, for calling itself again once a save ends. */
  const saveAgain = useRef<(variantId: string) => Promise<void>>(() => Promise.resolve());
  const save = useCallback(
    (variantId: string): Promise<void> => {
      const running = inFlight.current.get(variantId);
      if (running) return running;
      const quantity = unsaved.current.get(variantId);
      if (quantity === undefined) return Promise.resolve();
      const timer = timers.current.get(variantId);
      if (timer) clearTimeout(timer);
      timers.current.delete(variantId);

      const job = (async () => {
        let result: CartQuantityResult;
        try {
          result = await setCartQuantityAction(variantId, quantity);
        } catch {
          result = { ok: false, error: "unexpected", cart: null };
        }
        inFlight.current.delete(variantId);
        // Pressed again while this was saving: keep the newer choice and save it next.
        const newer = unsaved.current.get(variantId);
        const changedSince = newer !== undefined && newer !== quantity;
        if (!changedSince) unsaved.current.delete(variantId);
        if (result.cart) confirmed.current = result.cart;
        setErrors((before) => {
          const next = { ...before };
          if (result.ok || changedSince) delete next[variantId];
          else next[variantId] = result.error;
          return next;
        });
        // Without `unsaved` for this line, a refused or failed save shows the server's quantity again.
        setCart((before) => fromServer(confirmed.current, before, unsaved.current));
        markSaving();
        if (changedSince) await saveAgain.current(variantId);
      })();
      inFlight.current.set(variantId, job);
      markSaving();
      return job;
    },
    [markSaving],
  );
  useEffect(() => {
    saveAgain.current = save;
  }, [save]);

  const setQuantity = useCallback(
    (variantId: string, quantity: number) => {
      const next = withQuantity(cartRef.current, variantId, quantity);
      if (next === cartRef.current) return;
      cartRef.current = next;
      setCart(next);
      unsaved.current.set(variantId, quantity);
      setErrors((before) => {
        if (!(variantId in before)) return before;
        const rest = { ...before };
        delete rest[variantId];
        return rest;
      });
      const timer = timers.current.get(variantId);
      if (timer) clearTimeout(timer);
      // While a save runs, the next one starts when it ends (see `save`).
      if (!inFlight.current.has(variantId)) timers.current.set(variantId, setTimeout(() => void save(variantId), SAVE_DELAY_MS));
      markSaving();
    },
    [save, markSaving],
  );

  const flush = useCallback(async () => {
    // Each pass saves what is waiting; a press during a save adds another pass.
    for (let pass = 0; pass < 5 && (unsaved.current.size > 0 || inFlight.current.size > 0); pass += 1) {
      await Promise.all([...new Set([...unsaved.current.keys(), ...inFlight.current.keys()])].map((id) => save(id)));
    }
  }, [save]);

  // Hiding or leaving the page: save what is waiting without the delay (best effort on a full unload).
  useEffect(() => {
    const now = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const leaving = () => void flush();
    document.addEventListener("visibilitychange", now);
    window.addEventListener("pagehide", leaving);
    return () => {
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener("pagehide", leaving);
    };
  }, [flush]);

  const api = useMemo<CartApi>(() => ({ cart, locale, unit, errors, saving, setQuantity, flush }), [cart, locale, unit, errors, saving, setQuantity, flush]);
  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const api = useContext(CartContext);
  if (!api) throw new Error("useCart needs CartStateProvider");
  return api;
}

export function useCartLine(variantId: string): CartLineState | undefined {
  return useCart().cart.lines.find((l) => l.variantId === variantId);
}
