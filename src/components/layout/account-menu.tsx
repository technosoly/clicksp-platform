import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { toFaDigits } from "@/lib/persian-text";
import { customerLogoutAction } from "@/modules/identity/api/customer-actions";
import { displayPhone } from "@/modules/settings/domain/contact-info";

const userIcon = (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
);

/**
 * Desktop header account icon. Signed out it links to sign-in (through the
 * account page). Signed in, hovering or focusing it opens a small menu: «my
 * account panel» and, set apart below a divider, a red «sign out». Phones
 * use the account tab of the bottom bar instead, so this is never shown there.
 */
export async function AccountMenu({ className, locale, customer }: { className: string; locale: "fa" | "en"; customer: { name: string | null; phone: string } | null }) {
  const t = await getTranslations("Header");
  const trigger = (
    <Link href="/account" className={`${className} px-2`} aria-label={t("account")} title={customer ? undefined : t("account")} data-testid="header-account">
      {userIcon}
    </Link>
  );
  if (!customer) return trigger;
  const phone = displayPhone(customer.phone);
  return (
    <div className="group/account relative" data-testid="header-account-menu">
      {trigger}
      {/* pt-2 bridges the gap so the pointer can travel from the icon to the menu. */}
      <div className="invisible absolute end-0 top-full z-50 pt-2 opacity-0 transition duration-200 ease-out translate-y-1 group-hover/account:visible group-hover/account:translate-y-0 group-hover/account:opacity-100 group-focus-within/account:visible group-focus-within/account:translate-y-0 group-focus-within/account:opacity-100">
        <div className="w-60 overflow-hidden rounded-2xl border bg-card p-2 shadow-xl shadow-brand-charcoal/10">
          <div className="mb-2 flex items-center gap-3 rounded-xl bg-brand-charcoal px-3 py-2.5 text-brand-offwhite">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-orange text-white">{userIcon}</span>
            <span className="min-w-0">
              {customer.name ? <span className="block truncate text-sm font-semibold">{customer.name}</span> : null}
              <span dir="ltr" className="block truncate text-xs text-brand-silver">
                {locale === "fa" ? toFaDigits(phone) : phone}
              </span>
            </span>
          </div>
          <Link
            href="/account"
            className="group/item flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-200 hover:bg-brand-orange/10 hover:text-brand-orange-strong focus-visible:outline-2 focus-visible:outline-brand-orange active:scale-[0.97]"
            data-testid="header-account-panel"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent transition duration-200 group-hover/item:scale-110 group-hover/item:bg-brand-orange group-hover/item:text-white">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" />
                <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
                <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
                <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
              </svg>
            </span>
            {t("myPanel")}
          </Link>
          <div className="my-2 border-t" role="separator" />
          <form action={customerLogoutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              className="group/item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-destructive transition duration-200 hover:bg-destructive hover:text-white focus-visible:outline-2 focus-visible:outline-destructive active:scale-[0.97]"
              data-testid="header-account-logout"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 transition duration-200 group-hover/item:bg-white/20">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4.5 transition-transform duration-200 group-hover/item:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/item:-translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
                  <path d="M15 8l4 4-4 4M19 12H9" />
                </svg>
              </span>
              {t("logout")}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
