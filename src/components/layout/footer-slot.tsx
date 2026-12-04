"use client";

import type { ReactNode } from "react";
import { usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { isProductPath } from "./store-paths";

/**
 * Wraps the site footer. On a product page, phones and tablets (below lg)
 * leave the footer out: the page ends with the product, above the fixed
 * price and "add to cart" bar. Desktops always show it.
 */
export function FooterSlot({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className={cn(isProductPath(pathname) && "max-lg:hidden")} data-testid="footer-slot">
      {children}
    </div>
  );
}
