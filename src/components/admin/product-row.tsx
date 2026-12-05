"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { PRODUCT_ROW_COLUMNS } from "./product-row-columns";

/**
 * One product in the admin list: the summary cells, the row buttons
 * (status changes, full edit) and a "quick edit ▾" button that opens the
 * quick-edit form under the row. The form stays mounted while closed, so
 * what was typed survives closing and reopening it.
 */
export function ProductRow({
  cells,
  statusActions,
  fullEdit,
  panel,
  quickEditLabel,
  testId,
}: {
  /** Thumbnail, title, SKU, price and status cells. */
  cells: ReactNode;
  /** Small archive / back-to-draft / publish buttons. */
  statusActions: ReactNode;
  /** The full-edit link. */
  fullEdit: ReactNode;
  /** The quick-edit form; left out when the admin can't edit this product. */
  panel?: ReactNode;
  quickEditLabel: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={cn("border-b last:border-0", open && "bg-muted/20")} data-testid={testId}>
      <div className={cn("grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4", PRODUCT_ROW_COLUMNS)}>
        {cells}
        {/* Two lines on wide screens (small status buttons, then the edit buttons); one wrapping line below. */}
        <div className="col-span-2 flex flex-wrap items-center gap-1.5 xl:col-span-1 xl:flex-col xl:items-end">
          <div className="flex flex-wrap items-center gap-1.5">{statusActions}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {fullEdit}
            {panel ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-brand-orange-strong px-3 text-sm font-medium text-white hover:bg-brand-orange-strong/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                data-testid="admin-row-quick-edit"
              >
                {quickEditLabel}
                <svg aria-hidden viewBox="0 0 12 12" className={cn("size-3 transition-transform", open && "rotate-180")}>
                  <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {panel ? (
        <div id={panelId} hidden={!open} className="border-t bg-muted/30 px-3 py-3 sm:px-4">
          {panel}
        </div>
      ) : null}
    </div>
  );
}
