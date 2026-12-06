import type { BuilderDocument, Node } from "./document";
import { elementDef } from "./elements";

/** Changes to a document's element tree (pure; the editor's undo history keeps every result). */

export function newId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-4);
}

export function findNode(nodes: readonly Node[], id: string): Node | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children) {
      const f = findNode(n.children, id);
      if (f) return f;
    }
  }
  return null;
}

/** The parent's id (null at the top) and the index of a node. */
export function locate(nodes: readonly Node[], id: string, parent: string | null = null): { parent: string | null; index: number } | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.id === id) return { parent, index: i };
    if (n.children) {
      const f = locate(n.children, id, n.id);
      if (f) return f;
    }
  }
  return null;
}

/** Ids from the top down to the node (for breadcrumbs). */
export function pathTo(nodes: readonly Node[], id: string): string[] {
  for (const n of nodes) {
    if (n.id === id) return [n.id];
    if (n.children) {
      const p = pathTo(n.children, id);
      if (p.length) return [n.id, ...p];
    }
  }
  return [];
}

function mapChildren(nodes: Node[], parent: string | null, fn: (children: Node[]) => Node[]): Node[] {
  if (parent === null) return fn(nodes);
  return nodes.map((n) => {
    if (n.id === parent) return { ...n, children: fn(n.children ?? []) };
    if (n.children) return { ...n, children: mapChildren(n.children, parent, fn) };
    return n;
  });
}

export function updateNode(doc: BuilderDocument, id: string, fn: (n: Node) => Node): BuilderDocument {
  const visit = (nodes: Node[]): Node[] => nodes.map((n) => (n.id === id ? fn(n) : n.children ? { ...n, children: visit(n.children) } : n));
  return { ...doc, nodes: visit(doc.nodes) };
}

export function removeNode(doc: BuilderDocument, id: string): BuilderDocument {
  const visit = (nodes: Node[]): Node[] => nodes.filter((n) => n.id !== id).map((n) => (n.children ? { ...n, children: visit(n.children) } : n));
  return { ...doc, nodes: visit(doc.nodes) };
}

/** True when `id` is `ancestor` or inside it. */
export function isInside(nodes: readonly Node[], ancestor: string, id: string): boolean {
  const a = findNode(nodes, ancestor);
  return !!a && (a.id === id || !!findNode(a.children ?? [], id));
}

export function canHoldChildren(nodes: readonly Node[], parent: string | null): boolean {
  if (parent === null) return true;
  const p = findNode(nodes, parent);
  return !!p && !!elementDef(p.type)?.container;
}

export function insertNode(doc: BuilderDocument, parent: string | null, index: number, node: Node): BuilderDocument {
  if (!canHoldChildren(doc.nodes, parent)) return doc;
  return {
    ...doc,
    nodes: mapChildren(doc.nodes, parent, (children) => {
      const next = [...children];
      next.splice(Math.max(0, Math.min(index, next.length)), 0, node);
      return next;
    }),
  };
}

/** Moves a node to a new parent and index (the index counts the parent's children before the move). */
export function moveNode(doc: BuilderDocument, id: string, parent: string | null, index: number): BuilderDocument {
  if (parent !== null && isInside(doc.nodes, id, parent)) return doc;
  const from = locate(doc.nodes, id);
  const node = findNode(doc.nodes, id);
  if (!from || !node || !canHoldChildren(doc.nodes, parent)) return doc;
  const at = from.parent === parent && from.index < index ? index - 1 : index;
  return insertNode(removeNode(doc, id), parent, at, node);
}

/** A deep copy with new ids (native parts can't be copied: each shows once). */
export function cloneWithNewIds(node: Node): Node | null {
  if (node.type === "native") return null;
  const children = node.children?.map(cloneWithNewIds).filter((n): n is Node => n !== null);
  return { ...structuredClone({ ...node, children: undefined }), id: newId(), ...(children ? { children } : {}) };
}

export function duplicateNode(doc: BuilderDocument, id: string): { doc: BuilderDocument; id: string | null } {
  const node = findNode(doc.nodes, id);
  const at = locate(doc.nodes, id);
  const copy = node && cloneWithNewIds(node);
  if (!copy || !at) return { doc, id: null };
  return { doc: insertNode(doc, at.parent, at.index + 1, copy), id: copy.id };
}

/** A new element of a type with its default settings and style. */
export function createNode(type: string, children?: Node[]): Node {
  const def = elementDef(type);
  if (!def) throw new Error(`unknown element ${type}`);
  return { id: newId(), type, props: def.defaults(), ...(def.style ? { style: def.style() } : {}), ...(def.container ? { children: children ?? [] } : {}) };
}

/** Palette entries that make a small tree (columns with their columns, nested containers). */
export const PRESETS: Record<string, () => Node> = {
  columns: () => createNode("columns", [createNode("container"), createNode("container")]),
  nested: () => createNode("container", [createNode("container"), createNode("container")]),
};
