/**
 * The cart's quantities and money as the browser shows them while the
 * customer presses + and − (pure, no I/O; safe in client components).
 *
 * The server stays the authority: every change is sent to it and its answer
 * replaces this guess. Until then the line total, subtotal and "can check
 * out" are worked out here from the unit price and order limits the server
 * last sent, so the numbers change the moment a button is pressed. Stock is
 * never sent to the browser; what the server said about the quantities it
 * has seen (enough at 3, not enough at 6) is kept per line so a known
 * shortage stays flagged and + stops there.
 */
import { add, multiply, ZERO, type Rial } from "@/lib/money";
import { MAX_LINE_QUANTITY, type LineProblem } from "./cart-rules";

export interface CartLineState {
  variantId: string;
  quantity: number;
  /** null when the part can no longer be bought. */
  unitPrice: Rial | null;
  minQty: number;
  maxQty: number | null;
  problem: LineProblem | null;
  lineTotal: Rial | null;
  /** Lowest quantity the server said is more than the stock on hand (null: none seen). */
  shortFrom: number | null;
}

export interface CartState {
  lines: CartLineState[];
  subtotal: Rial;
  ready: boolean;
}

/** One line as the server read it (prices, limits and problem all fresh). */
export interface ServerCartLine {
  variantId: string;
  quantity: number;
  unitPrice: Rial | null;
  minQty: number;
  maxQty: number | null;
  problem: LineProblem | null;
  lineTotal: Rial | null;
}

export interface ServerCart {
  lines: ServerCartLine[];
  subtotal: Rial;
  ready: boolean;
}

/** Problems the browser can't judge (they depend on stock or the catalogue) and keeps as the server said. */
const SERVER_ONLY: ReadonlySet<LineProblem> = new Set(["unavailable", "out_of_stock"]);

function totals(lines: CartLineState[]): CartState {
  const subtotal = lines.reduce((sum, l) => (l.lineTotal !== null && l.problem === null ? add(sum, l.lineTotal) : sum), ZERO);
  return { lines, subtotal, ready: lines.length > 0 && lines.every((l) => l.problem === null) };
}

/** What the server said, plus what an earlier answer taught about the line's stock. */
function fromServerLine(line: ServerCartLine, before?: CartLineState): CartLineState {
  let shortFrom = before?.shortFrom ?? null;
  if (line.problem === "not_enough_stock") shortFrom = shortFrom === null ? line.quantity : Math.min(shortFrom, line.quantity);
  else if (line.problem === "out_of_stock") shortFrom = 1;
  // Enough stock now for this quantity: an older shortage at or below it no longer holds.
  else if (line.problem === null && shortFrom !== null && shortFrom <= line.quantity) shortFrom = null;
  return { ...line, shortFrom };
}

/** The lowest and highest quantity the − and + buttons may reach. */
export function quantityRange(line: CartLineState): { min: number; max: number } {
  const limit = Math.min(line.maxQty ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY);
  return { min: Math.max(1, line.minQty), max: line.shortFrom === null ? limit : Math.min(limit, line.shortFrom - 1) };
}

/** The line at a new quantity, judged with what the browser knows. */
export function lineAt(line: CartLineState, quantity: number): CartLineState {
  let problem: LineProblem | null;
  if (line.unitPrice === null) problem = "unavailable";
  else if (line.problem !== null && SERVER_ONLY.has(line.problem)) problem = line.problem;
  else if (quantity < line.minQty) problem = "below_minimum";
  else if (line.maxQty !== null && quantity > line.maxQty) problem = "above_maximum";
  else if (line.shortFrom !== null && quantity >= line.shortFrom) problem = "not_enough_stock";
  else problem = null;
  const lineTotal = line.unitPrice !== null && problem === null ? multiply(line.unitPrice, quantity) : null;
  return { ...line, quantity, problem, lineTotal };
}

/** The cart with one line's quantity changed, totals included. A missing line leaves the cart as it is. */
export function withQuantity(cart: CartState, variantId: string, quantity: number): CartState {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return cart;
  if (!cart.lines.some((l) => l.variantId === variantId)) return cart;
  return totals(cart.lines.map((l) => (l.variantId === variantId ? lineAt(l, quantity) : l)));
}

/**
 * The server's cart as the new truth. Lines whose newer quantity has not been
 * saved yet (`unsaved`) keep the quantity the customer chose, judged again on
 * the fresh prices and limits.
 */
export function fromServer(server: ServerCart, before?: CartState, unsaved?: ReadonlyMap<string, number>): CartState {
  const previous = new Map(before?.lines.map((l) => [l.variantId, l]));
  const lines = server.lines.map((line) => {
    const fresh = fromServerLine(line, previous.get(line.variantId));
    const wanted = unsaved?.get(line.variantId);
    return wanted !== undefined && wanted !== fresh.quantity ? lineAt(fresh, wanted) : fresh;
  });
  return totals(lines);
}
