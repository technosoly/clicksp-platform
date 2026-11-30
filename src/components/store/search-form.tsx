import { getTranslations } from "next-intl/server";
import { getLocale } from "next-intl/server";

/** Plain GET search form: works without JavaScript. `compact` matches the desktop header items (36px tall). */
export async function SearchForm({ defaultValue = "", className, testId = "search-form", placeholder, compact = false }: { defaultValue?: string; className?: string; testId?: string; placeholder?: string; compact?: boolean }) {
  const t = await getTranslations("Shop");
  const locale = await getLocale();
  return (
    <form action={`/${locale}/search`} method="get" role="search" className={className} data-testid={testId}>
      <label htmlFor={`${testId}-q`} className="sr-only">
        {t("searchLabel")}
      </label>
      <div className="flex">
        <input
          id={`${testId}-q`}
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder={placeholder ?? t("searchPlaceholder")}
          maxLength={100}
          enterKeyHint="search"
          className={`${compact ? "h-9 rounded-s-lg text-sm" : "h-11 rounded-s-md text-base"} min-w-0 flex-1 border border-input bg-background px-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring`}
        />
        <button type="submit" className={`${compact ? "h-9 rounded-e-lg px-3 text-sm" : "h-11 rounded-e-md px-4"} bg-primary font-semibold text-primary-foreground hover:bg-primary/90`}>
          {t("search")}
        </button>
      </div>
    </form>
  );
}
