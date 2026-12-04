import { describe, expect, it } from "vitest";
import { closeSign, dragOffset, lockGesture, panelAxis, releaseVelocity, shouldClose } from "./panel-gesture";
import { isProductPath } from "./store-paths";

describe("slide panel finger drag", () => {
  it("closes each panel toward its own edge, mirrored between Persian and English", () => {
    expect(panelAxis("bottom")).toBe("y");
    expect(panelAxis("start")).toBe("x");
    expect(closeSign("bottom", true)).toBe(1);
    expect(closeSign("bottom", false)).toBe(1);
    // Persian: the menu (start) sits on the right and leaves to the right; the cart (end) leaves to the left.
    expect(closeSign("start", true)).toBe(1);
    expect(closeSign("end", true)).toBe(-1);
    expect(closeSign("start", false)).toBe(-1);
    expect(closeSign("end", false)).toBe(1);
  });

  it("waits until the finger has moved past the slop", () => {
    expect(lockGesture(2, 3, "bottom", true, { fromGrip: true, atTop: true })).toBeNull();
  });

  it("drags the bottom sheet down from its handle, or from its list only when scrolled to the top", () => {
    expect(lockGesture(0, 20, "bottom", true, { fromGrip: true, atTop: false })).toBe("drag");
    expect(lockGesture(0, 20, "bottom", true, { fromGrip: false, atTop: true })).toBe("drag");
    expect(lockGesture(0, 20, "bottom", true, { fromGrip: false, atTop: false })).toBe("ignore");
    // Upward or sideways is a scroll, not a drag.
    expect(lockGesture(0, -20, "bottom", true, { fromGrip: true, atTop: true })).toBe("ignore");
    expect(lockGesture(20, 5, "bottom", true, { fromGrip: true, atTop: true })).toBe("ignore");
  });

  it("drags a side panel only sideways toward its edge, leaving vertical scrolling alone", () => {
    expect(lockGesture(20, 4, "start", true, { fromGrip: false, atTop: false })).toBe("drag");
    expect(lockGesture(-20, 4, "start", true, { fromGrip: false, atTop: false })).toBe("ignore");
    expect(lockGesture(-20, 4, "end", true, { fromGrip: false, atTop: false })).toBe("drag");
    expect(lockGesture(4, 20, "end", true, { fromGrip: false, atTop: false })).toBe("ignore");
  });

  it("follows the finger toward closing and resists the other way", () => {
    expect(dragOffset(120, 1)).toBe(120);
    expect(dragOffset(-120, -1)).toBe(120);
    expect(dragOffset(-50, 1)).toBe(-10);
    expect(dragOffset(-500, 1)).toBe(-24);
  });

  it("closes past a third of the way or on a flick, and springs back otherwise", () => {
    expect(shouldClose(400, 800, 0)).toBe(true);
    expect(shouldClose(100, 800, 0)).toBe(false);
    expect(shouldClose(40, 800, 0.8)).toBe(true);
    expect(shouldClose(400, 800, -0.5)).toBe(false);
    expect(shouldClose(-10, 800, 2)).toBe(false);
  });

  it("measures the release speed over the last 100 ms", () => {
    expect(releaseVelocity([])).toBe(0);
    expect(
      releaseVelocity([
        { t: 0, offset: 0 },
        { t: 200, offset: 10 },
        { t: 250, offset: 40 },
        { t: 300, offset: 90 },
      ]),
    ).toBe(0.8);
  });
});

describe("product page footer", () => {
  it("recognises product pages only", () => {
    expect(isProductPath("/p/brake-pad")).toBe(true);
    expect(isProductPath("/shop")).toBe(false);
    expect(isProductPath("/")).toBe(false);
    expect(isProductPath("/pages/about")).toBe(false);
  });
});
