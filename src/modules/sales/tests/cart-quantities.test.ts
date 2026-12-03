import { describe, expect, it } from "vitest";
import { fromServer, quantityRange, withQuantity, type ServerCart } from "../domain/cart-quantities";

const server = (quantity: number, problem: ServerCart["lines"][number]["problem"] = null, extra: Partial<ServerCart["lines"][number]> = {}): ServerCart => {
  const lineTotal = problem === null ? 300_000n * BigInt(quantity) : null;
  return {
    lines: [
      { variantId: "a", quantity, unitPrice: 300_000n, minQty: 1, maxQty: null, problem, lineTotal, ...extra },
      { variantId: "b", quantity: 1, unitPrice: 50_000n, minQty: 1, maxQty: null, problem: null, lineTotal: 50_000n },
    ],
    subtotal: (lineTotal ?? 0n) + 50_000n,
    ready: problem === null,
  };
};

describe("cart quantities in the browser", () => {
  it("changes the line total and subtotal at once, in integer Rial", () => {
    const cart = withQuantity(fromServer(server(2)), "a", 3);
    expect(cart.lines[0]!.lineTotal).toBe(900_000n);
    expect(cart.subtotal).toBe(950_000n);
    expect(cart.ready).toBe(true);
  });

  it("flags order limits it can check itself", () => {
    const limited = fromServer(server(2, null, { minQty: 2, maxQty: 4 }));
    expect(quantityRange(limited.lines[0]!)).toEqual({ min: 2, max: 4 });
    const over = withQuantity(limited, "a", 5);
    expect(over.lines[0]!.problem).toBe("above_maximum");
    expect(over.lines[0]!.lineTotal).toBeNull();
    expect(over.subtotal).toBe(50_000n);
    expect(over.ready).toBe(false);
  });

  it("remembers a shortage the server reported and stops + below it", () => {
    const short = fromServer(server(6, "not_enough_stock"));
    expect(quantityRange(short.lines[0]!).max).toBe(5);
    expect(withQuantity(short, "a", 7).lines[0]!.problem).toBe("not_enough_stock");
    const lower = withQuantity(short, "a", 5);
    expect(lower.lines[0]!.problem).toBeNull();
    expect(lower.lines[0]!.lineTotal).toBe(1_500_000n);
    // The server later says 6 is fine (stock came in): the old shortage is dropped.
    expect(fromServer(server(6), short).lines[0]!.shortFrom).toBeNull();
  });

  it("keeps out-of-stock and unavailable lines as the server said", () => {
    const out = fromServer(server(2, "out_of_stock"));
    expect(withQuantity(out, "a", 1).lines[0]!.problem).toBe("out_of_stock");
    const gone = fromServer(server(2, "unavailable", { unitPrice: null }));
    expect(withQuantity(gone, "a", 1).lines[0]!.lineTotal).toBeNull();
  });

  it("keeps a quantity not yet saved over an older server answer, and rolls back without one", () => {
    const shown = withQuantity(fromServer(server(2)), "a", 4);
    expect(fromServer(server(3), shown, new Map([["a", 4]])).lines[0]!.quantity).toBe(4);
    expect(fromServer(server(2), shown).lines[0]!.quantity).toBe(2);
  });

  it("ignores impossible quantities and unknown lines", () => {
    const cart = fromServer(server(2));
    expect(withQuantity(cart, "a", 0)).toBe(cart);
    expect(withQuantity(cart, "a", 1.5)).toBe(cart);
    expect(withQuantity(cart, "zzz", 3)).toBe(cart);
  });
});
