/**
 * Which photo the product page shows for each version (colour, model).
 * A version shows its own photo (the first one assigned to it, in gallery
 * order). Without one, it borrows the photo of another version in the same
 * colour, so one red photo serves every red model. Otherwise it has none and
 * the gallery stays where it is.
 */
export function variantImageIds(
  variants: readonly { id: string; color: string | null }[],
  media: readonly { id: string; kind: "image" | "video"; variantId: string | null }[],
): Map<string, string> {
  const own = new Map<string, string>();
  for (const m of media) {
    if (m.kind === "image" && m.variantId && !own.has(m.variantId)) own.set(m.variantId, m.id);
  }
  const byColor = new Map<string, string>();
  for (const v of variants) {
    const image = own.get(v.id);
    if (image && v.color && !byColor.has(v.color)) byColor.set(v.color, image);
  }
  const out = new Map<string, string>();
  for (const v of variants) {
    const image = own.get(v.id) ?? (v.color ? byColor.get(v.color) : undefined);
    if (image) out.set(v.id, image);
  }
  return out;
}
