"use client";

import { useLocale, useTranslations } from "next-intl";
import { locales } from "@/lib/i18n/config";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";

const globe = (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

/**
 * Switches between /fa and /en while keeping the current page. The "boxed"
 * look (desktop header) shows each language as its own bordered button with
 * a globe icon, matching the other top bar items.
 */
export function LanguageSwitcher({ compact = false, boxed = false, itemClassName, look }: { compact?: boolean; boxed?: boolean; itemClassName?: string; look?: string }) {
  const t = useTranslations("LanguageSwitcher");
  const pathname = usePathname();
  const current = useLocale();

  return (
    <nav aria-label={t("label")} className={cn("flex items-center", boxed ? "gap-1 text-sm" : compact ? "gap-0.5 text-xs" : "gap-1 text-sm")} data-look={look}>
      {locales.map((locale) => (
        <Link
          key={locale}
          href={pathname}
          locale={locale}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? "true" : undefined}
          data-testid={`lang-${locale}`}
          className={cn(
            boxed
              ? cn(itemClassName, locale === current && "border-brand-charcoal bg-brand-charcoal text-brand-offwhite hover:border-brand-orange hover:bg-brand-orange-strong hover:text-white")
              : compact
                ? "rounded px-2 py-1 transition-colors"
                : "rounded-md px-3 py-1.5 transition-colors",
            !boxed && (locale === current ? "bg-secondary text-secondary-foreground" : "hover:bg-accent"),
          )}
        >
          {boxed ? globe : null}
          {t(locale)}
        </Link>
      ))}
    </nav>
  );
}
