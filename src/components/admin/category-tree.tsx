"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useMemo, useState, startTransition, type DragEvent } from "react";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import type { ActionState } from "@/modules/identity/api/admin-action";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

export interface TreeCategory {
  id: string;
  parentId: string | null;
  name: string;
  isActive: boolean;
  missingEnglish: boolean;
  productCount: string;
  editable: boolean;
}

type Drop = { id: string; where: "before" | "after" | "inside" };

/**
 * The category tree with drag and drop: drop a category on the middle of
 * another to put it inside (a subcategory), or near its top or bottom edge
 * to put it before or after it. Phones, which can't drag, get buttons to
 * move up and down and in and out a level. Every move is checked and saved
 * on the server; the page then shows the stored tree.
 */
export function CategoryTree({ rows, action, canMove }: { rows: TreeCategory[]; action: Action; canMove: boolean }) {
  const t = useTranslations("AdminCatalog");
  const common = useTranslations("AdminForms");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Drop | null>(null);

  const children = useMemo(() => {
    const map = new Map<string | null, TreeCategory[]>();
    const ids = new Set(rows.map((r) => r.id));
    for (const r of rows) {
      const key = r.parentId && ids.has(r.parentId) ? r.parentId : null;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return map;
  }, [rows]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  const isInside = (id: string, ancestor: string): boolean => {
    let node = byId.get(id);
    while (node) {
      if (node.id === ancestor) return true;
      node = node.parentId ? byId.get(node.parentId) : undefined;
    }
    return false;
  };

  const save = (id: string, parentId: string | null, order: string[]) => {
    const form = new FormData();
    form.set("locale", locale);
    form.set("categoryId", id);
    form.set("parentId", parentId ?? "");
    form.set("order", JSON.stringify(order));
    startTransition(() => formAction(form));
  };

  const siblingsOf = (parentId: string | null) => (children.get(parentId) ?? []).map((c) => c.id);

  const move = (id: string, drop: Drop) => {
    if (id === drop.id || isInside(drop.id, id)) return;
    const target = byId.get(drop.id);
    if (!target) return;
    if (drop.where === "inside") {
      save(id, target.id, [...siblingsOf(target.id).filter((x) => x !== id), id]);
      return;
    }
    const parentId = target.parentId && byId.has(target.parentId) ? target.parentId : null;
    const list = siblingsOf(parentId).filter((x) => x !== id);
    const at = list.indexOf(target.id) + (drop.where === "after" ? 1 : 0);
    list.splice(at, 0, id);
    save(id, parentId, list);
  };

  const step = (id: string, how: "up" | "down" | "in" | "out") => {
    const node = byId.get(id)!;
    const parentId = node.parentId && byId.has(node.parentId) ? node.parentId : null;
    const list = siblingsOf(parentId);
    const i = list.indexOf(id);
    if (how === "up" && i > 0) move(id, { id: list[i - 1]!, where: "before" });
    if (how === "down" && i < list.length - 1) move(id, { id: list[i + 1]!, where: "after" });
    if (how === "in" && i > 0) move(id, { id: list[i - 1]!, where: "inside" });
    if (how === "out" && parentId) move(id, { id: parentId, where: "after" });
  };

  const zone = (e: DragEvent<HTMLElement>): Drop["where"] => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
  };

  const render = (parentId: string | null, depth: number) => {
    const list = children.get(parentId) ?? [];
    if (list.length === 0) return null;
    return (
      <ul className={cn("space-y-1", depth > 0 && "ms-5 border-s ps-2")} role={depth === 0 ? "tree" : "group"}>
        {list.map((c, index) => {
          const isOver = over?.id === c.id && dragging !== c.id;
          return (
            <li key={c.id} role="treeitem" aria-expanded={(children.get(c.id)?.length ?? 0) > 0 ? true : undefined} aria-selected={false}>
              <div
                draggable={canMove && !pending}
                onDragStart={(e) => {
                  setDragging(c.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", c.id);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
                onDragOver={(e) => {
                  if (!dragging || dragging === c.id || isInside(c.id, dragging)) return;
                  e.preventDefault();
                  const where = zone(e);
                  if (over?.id !== c.id || over.where !== where) setOver({ id: c.id, where });
                }}
                onDragLeave={() => setOver((o) => (o?.id === c.id ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = dragging ?? e.dataTransfer.getData("text/plain");
                  setOver(null);
                  setDragging(null);
                  if (id) move(id, { id: c.id, where: zone(e) });
                }}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md border bg-card px-2 py-2",
                  canMove && "cursor-grab active:cursor-grabbing",
                  dragging === c.id && "opacity-50",
                  isOver && over.where === "inside" && "border-brand-orange bg-accent",
                  isOver && over.where === "before" && "border-t-4 border-t-brand-orange",
                  isOver && over.where === "after" && "border-b-4 border-b-brand-orange",
                )}
                data-testid="admin-category-node"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {canMove ? (
                    <span aria-hidden className="select-none text-muted-foreground">
                      ⠿
                    </span>
                  ) : null}
                  {c.editable ? (
                    <Link href={`/admin/categories/${c.id}`} className="truncate font-medium hover:text-brand-orange-strong" data-testid="admin-category-row">
                      {c.name}
                    </Link>
                  ) : (
                    <span className="truncate font-medium">{c.name}</span>
                  )}
                  {c.isActive ? null : <span className="rounded-full bg-destructive/10 px-2 text-xs text-destructive">{t("inactive")}</span>}
                  {c.missingEnglish ? <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">{t("missingEnglish")}</span> : null}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="hidden text-xs text-muted-foreground sm:inline">{c.productCount}</span>
                  {canMove ? (
                    <span className="flex gap-0.5">
                      {(
                        [
                          ["up", "↑", index > 0],
                          ["down", "↓", index < list.length - 1],
                          ["in", locale === "fa" ? "←" : "→", index > 0],
                          ["out", locale === "fa" ? "→" : "←", depth > 0],
                        ] as const
                      ).map(([how, icon, enabled]) => (
                        <button
                          key={how}
                          type="button"
                          disabled={!enabled || pending}
                          onClick={() => step(c.id, how)}
                          title={t(`treeMove.${how}`)}
                          aria-label={`${t(`treeMove.${how}`)}: ${c.name}`}
                          className="flex size-8 items-center justify-center rounded border text-sm hover:bg-accent disabled:opacity-30"
                        >
                          {icon}
                        </button>
                      ))}
                    </span>
                  ) : null}
                </span>
              </div>
              {render(c.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  const error = state.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : common.has(`errors.${state.error}`) ? common(`errors.${state.error}`) : common("errors.unexpected")) : null;
  return (
    <div className="space-y-3" aria-busy={pending}>
      {canMove ? <p className="text-sm text-muted-foreground">{t("treeHelp")}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {pending ? <p className="text-sm text-muted-foreground">{common("working")}</p> : null}
      {render(null, 0)}
      {canMove && dragging ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const id = dragging;
            setDragging(null);
            setOver(null);
            if (id) save(id, null, [...siblingsOf(null).filter((x) => x !== id), id]);
          }}
          className="rounded-md border-2 border-dashed p-3 text-center text-sm text-muted-foreground"
        >
          {t("treeDropTop")}
        </div>
      ) : null}
    </div>
  );
}
