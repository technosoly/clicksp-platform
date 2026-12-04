import { describe, expect, it } from "vitest";
import { variantImageIds } from "../domain/variant-images";

const img = (id: string, variantId: string | null) => ({ id, kind: "image" as const, variantId });

describe("variantImageIds", () => {
  it("gives each version its own photo, the first in gallery order", () => {
    const map = variantImageIds(
      [{ id: "red", color: "قرمز" }, { id: "blue", color: "آبی" }],
      [img("a", null), img("b", "blue"), img("c", "red"), img("d", "red")],
    );
    expect(map.get("red")).toBe("c");
    expect(map.get("blue")).toBe("b");
  });

  it("lets a version without a photo borrow one of the same colour", () => {
    const map = variantImageIds(
      [{ id: "red-a", color: "قرمز" }, { id: "red-b", color: "قرمز" }, { id: "plain", color: null }],
      [img("main", null), img("a", "red-a")],
    );
    expect(map.get("red-b")).toBe("a");
    expect(map.get("plain")).toBe("main");
  });

  it("falls back to the main photo (first image) for a version with none of its own", () => {
    const map = variantImageIds(
      [{ id: "red", color: "قرمز" }, { id: "blue", color: "آبی" }],
      [{ id: "clip", kind: "video", variantId: null }, img("main", null), img("r", "red")],
    );
    expect(map.get("red")).toBe("r");
    expect(map.get("blue")).toBe("main");
  });

  it("never picks a video", () => {
    const map = variantImageIds([{ id: "v", color: null }], [{ id: "x", kind: "video", variantId: "v" }]);
    expect(map.size).toBe(0);
  });
});
