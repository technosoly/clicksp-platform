"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Node } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import { isInside, pathTo } from "@/modules/pagebuilder/domain/tree";
import { cn } from "@/lib/utils/cn";
import { ElementIcon } from "./palette";
import { Icon, PATHS } from "./ui";

/**
 * The page's element tree: select, rename (double-click), and drag to
 * reorder or move into a layout element. Dropping on the upper or lower part
 * of a row puts the element before or after it; on the middle of a layout
 * element, inside it.
 */

type Drop = { id: string; where: "before" | "after" | "inside" };

export function Layers({
  nodes,
  selected,
  onSelect,
  onMove,
  onRename,
  label,
}: {
  nodes: readonly Node[];
  selected: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, target: Drop) => void;
  onRename: (id: string, label: string) => void;
  label: (n: Node) => string;
}) {
  const t = useTranslations("BuilderEditor");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const open = selected ? new Set(pathTo(nodes, selected)) : new Set<string>();

  const row = (n: Node, depth: number) => {
    const container = !!elementDef(n.type)?.container;
    const isClosed = closed.has(n.id) && !open.has(n.id);
    const hidden = Object.values(n.hide ?? {}).some(Boolean);
    return (
      <li key={n.id} role="treeitem" aria-selected={selected === n.id} aria-expanded={container ? !isClosed : undefined}>
        <div
          draggable={renaming !== n.id}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", n.id);
            setDragging(n.id);
          }}
          onDragEnd={() => {
            setDragging(null);
            setDrop(null);
          }}
          onDragOver={(e) => {
            if (!dragging || isInside(nodes, dragging, n.id)) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            const y = (e.clientY - r.top) / r.height;
            const where: Drop["where"] = container && y > 0.25 && y < 0.75 ? "inside" : y < 0.5 ? "before" : "after";
            setDrop((d) => (d?.id === n.id && d.where === where ? d : { id: n.id, where }));
          }}
          onDragLeave={() => setDrop((d) => (d?.id === n.id ? null : d))}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging && drop) onMove(dragging, drop);
            setDragging(null);
            setDrop(null);
          }}
          onClick={() => onSelect(n.id)}
          onDoubleClick={() => setRenaming(n.id)}
          style={{ paddingInlineStart: 6 + depth * 14 }}
          className={cn(
            "group relative flex h-8 cursor-pointer items-center gap-1.5 rounded-md pe-1 text-[13px]",
            selected === n.id ? "bg-brand-orange/12 font-semibold text-foreground" : "hover:bg-accent",
            dragging === n.id && "opacity-40",
            drop?.id === n.id && drop.where === "inside" && "outline-2 outline-brand-orange-strong",
            hidden && "text-muted-foreground",
          )}
          data-testid="pb-layer"
        >
          {drop?.id === n.id && drop.where !== "inside" ? <span className={cn("pointer-events-none absolute inset-x-1 h-0.5 rounded bg-brand-orange-strong", drop.where === "before" ? "top-0" : "bottom-0")} /> : null}
          {container ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setClosed((s) => {
                  const next = new Set(s);
                  if (next.has(n.id)) next.delete(n.id);
                  else next.add(n.id);
                  return next;
                });
              }}
              aria-label={isClosed ? t("layers.expand") : t("layers.collapse")}
              className="inline-flex size-5 items-center justify-center rounded hover:bg-background"
            >
              <Icon d={PATHS.chevron} className={cn("size-3 transition-transform", isClosed && "-rotate-90 rtl:rotate-90")} />
            </button>
          ) : (
            <span className="size-5" />
          )}
          <ElementIcon icon={elementDef(n.type)?.icon ?? "star"} className="size-4 shrink-0 text-muted-foreground" />
          {renaming === n.id ? (
            <input
              autoFocus
              defaultValue={n.label ?? ""}
              placeholder={label({ ...n, label: undefined })}
              maxLength={80}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                onRename(n.id, e.target.value.trim());
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setRenaming(null);
              }}
              className="h-6 min-w-0 flex-1 rounded border px-1 text-[13px]"
            />
          ) : (
            <span className="min-w-0 flex-1 truncate">{label(n)}</span>
          )}
          {hidden ? <Icon d={PATHS.eyeOff} className="size-3.5 shrink-0" /> : null}
        </div>
        {container && !isClosed && n.children?.length ? <ul role="group">{n.children.map((c) => row(c, depth + 1))}</ul> : null}
      </li>
    );
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2" data-testid="pb-layers">
      <p className="px-1 pb-2 text-[11px] leading-5 text-muted-foreground">{t("layers.help")}</p>
      {nodes.length ? (
        <ul role="tree" aria-label={t("layers.title")}>
          {nodes.map((n) => row(n, 0))}
        </ul>
      ) : (
        <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t("layers.empty")}</p>
      )}
    </div>
  );
}
