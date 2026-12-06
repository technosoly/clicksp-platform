"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatCount } from "@/lib/i18n/numbers";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { PanelTrigger } from "./slide-panel";

const icon = (d: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

/**
 * Phone-only bar fixed to the bottom of the screen, in reading order: home,
 * categories (opens the categories sheet), shop, cart (opens the cart drawer) and account.
 */
export function MobileTabBar({ count }: { count: number }) {
  const t = useTranslations("Header");
  const locale = useLocale() === "en" ? "en" : "fa";
  const pathname = usePathname();
  // Each item: an orange bar on its top edge and a tinted pill behind the icon
  // when it is the current section; a light tint on hover and a press-in on tap.
  const item = (active: boolean) =>
    cn(
      "group relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] transition-colors duration-200 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-orange motion-reduce:transition-none",
      "before:absolute before:top-0 before:h-[3px] before:w-10 before:rounded-b-full before:bg-primary before:transition-transform before:duration-200 motion-reduce:before:transition-none",
      active ? "font-bold text-primary before:scale-x-100" : "font-medium text-muted-foreground before:scale-x-0 hover:text-primary active:text-primary",
    );
  const pill = (active: boolean, child: ReactNode) => (
    <span
      className={cn(
        "relative flex h-8 w-14 items-center justify-center rounded-full transition duration-200 group-active:scale-90 motion-reduce:transition-none motion-reduce:group-active:scale-100",
        active ? "bg-primary/15" : "group-hover:bg-primary/10 group-active:bg-primary/15",
      )}
    >
      {child}
    </span>
  );
  const isOn = (p: string) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(`${p}/`));
  const onAccount = isOn("/account") || isOn("/login");
  return (
    <nav
      aria-label={t("menu")}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgb(0_0_0/0.06)] backdrop-blur lg:hidden"
      data-testid="mobile-tab-bar"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        <Link href="/" className={item(isOn("/"))} aria-current={isOn("/") ? "page" : undefined} data-testid="tab-home">
          {pill(isOn("/"), icon(<path d="M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9" />))}
          <span className="max-w-full text-center leading-tight break-words">{t("home")}</span>
        </Link>
        <PanelTrigger panel="categories" className={item(isOn("/c"))} testId="tab-categories">
          {pill(isOn("/c"), icon(<><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>))}
          <span className="max-w-full text-center leading-tight break-words">{t("categoriesShort")}</span>
        </PanelTrigger>
        <Link href="/shop" className={item(isOn("/shop"))} aria-current={isOn("/shop") ? "page" : undefined} data-testid="tab-shop">
          {pill(isOn("/shop"), icon(<><path d="M4 9h16l-1.2 10.2a1.5 1.5 0 0 1-1.5 1.3H6.7a1.5 1.5 0 0 1-1.5-1.3Z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></>))}
          <span className="max-w-full text-center leading-tight break-words">{t("shop")}</span>
        </Link>
        <PanelTrigger panel="cart" href="/cart" className={item(isOn("/cart"))} testId="tab-cart">
          {pill(isOn("/cart"), <span className="relative">
            {icon(<><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2l1.7-7.3H6" /></>)}
            {count > 0 ? (
              <span className="absolute -top-1.5 -end-2 min-w-[1.15rem] rounded-full bg-primary px-1 text-center text-[10px] leading-[1.15rem] text-primary-foreground" data-testid="tab-cart-count">
                {formatCount(count, locale)}
              </span>
            ) : null}
          </span>)}
          <span className="max-w-full text-center leading-tight break-words">{t("cart")}</span>
        </PanelTrigger>
        <Link href="/account" className={item(onAccount)} aria-current={onAccount ? "page" : undefined} data-testid="tab-account">
          {pill(onAccount, icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>))}
          <span className="max-w-full text-center leading-tight break-words">{t("account")}</span>
        </Link>
      </div>
    </nav>
  );
}
