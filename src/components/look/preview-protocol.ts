/**
 * Messages between the page appearance editor and the page in its preview
 * frame (same origin only; both sides check event.origin and the window).
 */
export const LOOK_PREVIEW_PARAM = "look-preview";

/** A wording change: text rendered as `from` (with its {placeholders} filled) is shown as `to`. */
export type TextSwap = { from: string; to: string };

export type ToPreview = {
  type: "clicksp-look:update";
  css: string;
  texts: TextSwap[];
  /** Elements the editor knows on this page, for picking by click and for the selection outline. */
  elements: { key: string; selector: string; label: string }[];
  selected: string | null;
  pick: boolean;
};

export type FromPreview = { type: "clicksp-look:ready"; path: string } | { type: "clicksp-look:pick"; key: string };
