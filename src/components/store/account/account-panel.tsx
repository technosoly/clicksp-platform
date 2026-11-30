"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface PanelSection {
  id: string;
  label: string;
  hint: string;
  icon: ReactNode;
  content: ReactNode;
}

/**
 * The account panel: boxed menu at the reading start (right in Persian) and
 * the chosen section in the larger area beside it. Switching sections
 * happens in the page (no reload); the address bar keeps #section so a
 * refresh or a shared link opens the same one. Every section stays mounted,
 * so a half-filled form survives a look at the orders.
 */
export function AccountPanel({ sections, footer, menuLabel }: { sections: PanelSection[]; footer: ReactNode; menuLabel: string }) {
  const [active, setActive] = useState(sections[0]!.id);

  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (sections.some((s) => s.id === id)) setActive(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [sections]);

  const choose = (id: string) => {
    setActive(id);
    window.history.replaceState(null, "", `#${id}`);
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[17rem_1fr] lg:gap-6">
      <nav aria-label={menuLabel} className="lg:sticky lg:top-4">
        <ul className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-col lg:overflow-visible lg:pb-0" role="tablist" aria-orientation="vertical">
          {sections.map((s) => {
            const on = s.id === active;
            return (
              <li key={s.id} className="shrink-0 lg:shrink" role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={`tab-${s.id}`}
                  aria-selected={on}
                  aria-controls={`panel-${s.id}`}
                  onClick={() => choose(s.id)}
                  className={cn(
                    "group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border p-3 text-start transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange active:scale-[0.97] lg:p-4",
                    on
                      ? "border-brand-orange bg-brand-orange text-white shadow-lg shadow-brand-orange/25"
                      : "bg-card hover:-translate-y-0.5 hover:border-brand-orange/50 hover:shadow-md hover:shadow-brand-orange/10",
                  )}
                  data-testid={`account-tab-${s.id}`}
                >
                  <span
                    className={cn(
                      "flex size-11 shrink-0 items-center justify-center rounded-xl transition duration-300 group-hover:-rotate-6 group-hover:scale-110",
                      on ? "bg-white/20 text-white" : "bg-brand-orange/10 text-brand-orange-strong",
                    )}
                  >
                    {s.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap font-bold">{s.label}</span>
                    <span className={cn("hidden text-xs lg:block", on ? "text-white/80" : "text-muted-foreground")}>{s.hint}</span>
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className={cn("ms-auto hidden size-4 shrink-0 transition duration-300 lg:block ltr:-scale-x-100", on ? "opacity-100" : "opacity-0 group-hover:opacity-60")}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
              </li>
            );
          })}
          <li className="shrink-0 lg:mt-2 lg:border-t lg:pt-4 lg:shrink" role="presentation">
            {footer}
          </li>
        </ul>
      </nav>
      <div className="min-w-0">
        {sections.map((s) => (
          <section
            key={s.id}
            id={`panel-${s.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${s.id}`}
            hidden={s.id !== active}
            className="account-panel-in rounded-3xl border bg-card p-5 shadow-sm sm:p-7"
            data-testid={`account-panel-${s.id}`}
          >
            {s.content}
          </section>
        ))}
      </div>
    </div>
  );
}
