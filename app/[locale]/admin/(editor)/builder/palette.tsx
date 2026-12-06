"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { IconSvg } from "@/components/builder/render/nodes";
import type { Node } from "@/modules/pagebuilder/domain/document";
import { ELEMENT_GROUPS, ELEMENTS, type ElementDef } from "@/modules/pagebuilder/domain/elements";
import { ICONS, type IconKey } from "@/modules/pagebuilder/domain/icons";
import { createNode, PRESETS } from "@/modules/pagebuilder/domain/tree";
import { control } from "./ui";

/** Element icons that are not in the shared icon set. */
const OWN: Record<string, string> = {
  heading: "M6 4v16M18 4v16M6 12h12",
  text: "M4 6h16M4 10h16M4 14h10M4 18h12",
  image: "M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01",
  video: "M4 6h12v12H4zM16 10l4-2v8l-4-2",
  button: "M4 8h16v8H4zM9 12h6",
  divider: "M3 12h18",
  spacer: "M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4",
  code: "m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14",
  container: "M4 4h16v16H4z",
  section: "M3 6h18v12H3zM3 9h18",
  columns: "M4 4h7v16H4zM13 4h7v16h-7z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  flex: "M4 8h4v8H4zM10 8h4v8h-4zM16 8h4v8h-4z",
  gallery: "M3 7h14v12H3zM7 3h14v12M3 15l4-4 4 4",
  carousel: "M7 6h10v12H7zM3 9v6M21 9v6",
  tabs: "M3 8h18v12H3zM3 8V5h6v3M9 5h6v3",
  accordion: "M4 5h16v4H4zM4 11h16v4H4zM4 17h16v2H4z",
  countdown: "M12 8v4l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  form: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h4",
  html: "M5 3h14l-1.5 16L12 21l-5.5-2z",
  native: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  menu: "M4 6h16M4 12h16M4 18h16",
  nested: "M3 3h18v18H3zM7 7h4v10H7zM13 7h4v10h-4z",
};

export function ElementIcon({ icon, className = "size-5" }: { icon: string; className?: string }) {
  if (OWN[icon])
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={OWN[icon]} />
      </svg>
    );
  return <IconSvg icon={(icon in ICONS ? icon : "star") as IconKey} className={className} />;
}

type Entry = { key: string; icon: string; make: () => Node };

export function Palette({ onDragStart, onAdd, typeLabel }: { onDragStart: (make: () => Node, label: string, e: React.PointerEvent) => void; onAdd: (node: Node) => void; typeLabel: (type: string) => string }) {
  const t = useTranslations("BuilderEditor");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const entries = (group: string): Entry[] => {
    const list: Entry[] = ELEMENTS.filter((e: ElementDef) => e.group === group && !e.hidden).map((e) => ({ key: e.type, icon: e.icon, make: PRESETS[e.type] ?? (() => createNode(e.type)) }));
    if (group === "layout") list.push({ key: "nested", icon: "nested", make: PRESETS.nested! });
    return list.filter((e) => !q || label(e.key).toLowerCase().includes(q) || e.key.toLowerCase().includes(q));
  };
  const label = (key: string) => (key === "nested" ? t("presets.nested") : typeLabel(key));
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="pb-palette">
      <div className="border-b p-3">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("palette.search")} aria-label={t("palette.search")} className={control} />
        <p className="mt-2 text-[11px] leading-5 text-muted-foreground">{t("palette.help")}</p>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {ELEMENT_GROUPS.map((g) => {
          const list = entries(g);
          if (!list.length) return null;
          return (
            <section key={g}>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{t(`groups.${g}`)}</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {list.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    title={t("palette.tip", { name: label(e.key) })}
                    onPointerDown={(ev) => {
                      if (ev.button !== 0) return;
                      onDragStart(e.make, label(e.key), ev);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        onAdd(e.make());
                      }
                    }}
                    className="flex aspect-[5/4] touch-none select-none flex-col items-center justify-center gap-1.5 rounded-lg border bg-background p-1.5 text-center text-[11px] leading-4 transition-colors hover:border-brand-orange-strong/60 hover:bg-brand-orange/5 active:cursor-grabbing"
                    data-testid={`pb-add-${e.key}`}
                  >
                    <ElementIcon icon={e.icon} />
                    <span className="line-clamp-2">{label(e.key)}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
