/**
 * Finger-drag math for the slide panels (phone menu, categories sheet, cart
 * drawer, shop filters). Pure functions, so they are unit tested; the panel
 * component only reads touches and applies the numbers.
 *
 * Offsets are in pixels toward closing: 0 is fully open, the panel's size is
 * fully closed. Velocity is in pixels per millisecond toward closing.
 */
export type PanelSide = "start" | "end" | "bottom";

/** Movement (pixels) before a touch is decided as a drag or a scroll. */
export const DRAG_SLOP = 6;
/** A flick at least this fast toward closing closes the panel, however short. */
export const FLICK_VELOCITY = 0.5;
/** Without a flick, the panel closes once it is dragged this share of its size. */
export const CLOSE_FRACTION = 0.3;

/** The axis the panel moves along. */
export function panelAxis(side: PanelSide): "x" | "y" {
  return side === "bottom" ? "y" : "x";
}

/**
 * Screen direction of closing on the panel's axis: +1 is right (x) or down (y).
 * The bottom sheet closes downward; a side panel closes toward its own edge,
 * which flips with the reading direction ("start" is the right edge in Persian).
 */
export function closeSign(side: PanelSide, rtl: boolean): 1 | -1 {
  if (side === "bottom") return 1;
  const startEdge = rtl ? 1 : -1;
  return side === "start" ? startEdge : startEdge === 1 ? -1 : 1;
}

/**
 * Decides what a touch is once it has moved past the slop: a panel "drag", or
 * "ignore" (a scroll or a swipe the wrong way, left to the browser). null means
 * not decided yet. The bottom sheet is dragged down only from its handle and
 * title, or from its list when the list is scrolled to the top; side panels
 * are dragged sideways toward their edge from anywhere.
 */
export function lockGesture(
  dx: number,
  dy: number,
  side: PanelSide,
  rtl: boolean,
  { fromGrip, atTop }: { fromGrip: boolean; atTop: boolean },
): "drag" | "ignore" | null {
  if (Math.hypot(dx, dy) < DRAG_SLOP) return null;
  if (side === "bottom") {
    if (Math.abs(dy) <= Math.abs(dx) || dy <= 0) return "ignore";
    return fromGrip || atTop ? "drag" : "ignore";
  }
  if (Math.abs(dx) <= Math.abs(dy)) return "ignore";
  return dx * closeSign(side, rtl) > 0 ? "drag" : "ignore";
}

/**
 * How far the panel follows a finger that moved `delta` pixels on its axis:
 * one to one toward closing, and a short stiff stretch (at most 24 px) the
 * other way, so pulling it further open feels held rather than broken.
 */
export function dragOffset(delta: number, sign: 1 | -1): number {
  const d = delta * sign;
  return d >= 0 ? d : Math.max(d * 0.2, -24);
}

/** Close on a quick flick toward the edge, or once dragged far enough; a flick back keeps it open. */
export function shouldClose(offset: number, size: number, velocity: number): boolean {
  if (offset <= 0) return false;
  if (velocity >= FLICK_VELOCITY) return true;
  if (velocity <= -FLICK_VELOCITY / 2) return false;
  return offset >= size * CLOSE_FRACTION;
}

/** Velocity from the recent samples ({t, offset}), over about the last 100 ms. */
export function releaseVelocity(samples: { t: number; offset: number }[]): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1]!;
  let first = samples[0]!;
  for (const s of samples) {
    if (last.t - s.t <= 100) {
      first = s;
      break;
    }
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.offset - first.offset) / dt : 0;
}
