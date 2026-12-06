import type { Menu } from "@/modules/appearance/domain/document";
import type { BuilderDocument } from "@/modules/pagebuilder/domain/document";
import type { RichText } from "@/modules/pagebuilder/domain/rich-text";
import type { Device } from "@/modules/pagebuilder/domain/style";

/**
 * Messages between the page builder (admin) and its preview frame (a store
 * page opened with ?look-preview=1&pb-edit=<page id>). Same origin only:
 * both sides check event.origin and the window the message came from.
 */

export const PB_EDIT_PARAM = "pb-edit";

export type DropTarget = { parent: string | null; index: number };

export type CanvasLabels = { types: Record<string, string>; natives: Record<string, string>; empty: string; parent: string; duplicate: string; remove: string; move: string; drop: string; loading: string };

export type ToCanvas =
  | {
      type: "pb:state";
      doc: BuilderDocument;
      selected: string | null;
      device: Device;
      embedVersion: number;
      menus: Menu[];
      labels: CanvasLabels;
    }
  | { type: "pb:drag"; x: number; y: number; moving: string | null }
  | { type: "pb:dragend" }
  | { type: "pb:reveal"; id: string };

export type FromCanvas =
  | { type: "pb:ready"; docId: string }
  | { type: "pb:select"; id: string | null }
  | { type: "pb:target"; target: DropTarget | null }
  | { type: "pb:move"; id: string; target: DropTarget }
  | { type: "pb:text"; id: string; field: string; value: string }
  | { type: "pb:rich"; id: string; field: string; blocks: RichText }
  /** Wording of a built-in store part edited in place: the text the page was drawn with, and the new text. */
  | { type: "pb:wording"; from: string; to: string }
  | { type: "pb:command"; command: "duplicate" | "remove" | "parent"; id: string }
  | { type: "pb:key"; key: string; ctrl: boolean; shift: boolean };

/** Cache key of a store element's server-drawn content: its type and settings. */
export const storeKey = (node: { type: string; props: Record<string, unknown> }) => `${node.type}:${JSON.stringify(node.props)}`;
