import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccountPanel } from "@/components/store/account/account-panel";
import { OrderDetailsButton } from "@/components/store/account/order-details-button";
import { ProfileForm } from "@/components/store/account/profile-form";
import { shopLocale } from "@/components/store/shop-locale";
import { Link, redirect } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { toFaDigits } from "@/lib/persian-text";
import { customerLogoutAction } from "@/modules/identity/api/customer-actions";
import { currentCustomer, myProfile } from "@/modules/identity/service/current-customer";
import { orderDateTime, orderNumberDisplay } from "@/modules/sales/api/invoice";
import { panelStatus, type PanelStatus } from "@/modules/sales/domain/account-status";
import { myDefaultAddress } from "@/modules/sales/service/addresses";
import { myOrders } from "@/modules/sales/service/checkout";
import { displayPhone } from "@/modules/settings/domain/contact-info";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { PROVINCES } from "@/modules/shipping/service/provinces";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Account" });
  return { title: t("title"), robots: { index: false } };
}

const STATUS_TONE: Record<PanelStatus, string> = {
  unpaid: "bg-destructive/10 text-destructive",
  awaiting_shipment: "bg-amber-100 text-amber-800",
  shipped: "bg-success/10 text-success",
  cancelled: "bg-muted text-muted-foreground",
  return_requested: "bg-brand-orange/10 text-brand-orange-strong",
  returned: "bg-muted text-muted-foreground",
  refunded: "bg-muted text-muted-foreground",
};

const svg = (d: React.ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

/** The customer's account panel: profile and orders, switched in the page. */
export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = shopLocale(raw);
  const me = await currentCustomer();
  if (!me) redirect({ href: "/login", locale });
  const customer = me!;
  const [t, profile, address, orders, unit] = await Promise.all([getTranslations("AccountPanel"), myProfile(customer), myDefaultAddress(customer), myOrders(customer), getDisplayUnit()]);
  const phone = displayPhone(customer.phone);
  const mobile = locale === "fa" ? toFaDigits(phone) : phone;
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ");

  const profileSection = (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-extrabold">{t("profile.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("profile.help")}</p>
      </div>
      <ProfileForm
        provinces={PROVINCES.map((p) => ({ code: p.code, name: p[locale] }))}
        initial={{
          firstName: profile.firstName,
          lastName: profile.lastName,
          gender: profile.gender,
          mobile,
          address: address
            ? { provinceCode: address.provinceCode ?? "", city: address.city, addressLine: address.addressLine, plaque: address.plaque ?? "", unit: address.unit ?? "", postalCode: address.postalCode ?? "" }
            : null,
        }}
      />
    </div>
  );

  const ordersSection = (
    <div className="space-y-5" data-testid="account-orders">
      <h2 className="text-xl font-extrabold">{t("orders.title")}</h2>
      {orders.length === 0 ? (
        <div className="space-y-4 rounded-2xl border border-dashed p-8 text-center">
          <p className="text-muted-foreground" data-testid="account-orders-empty">
            {t("orders.empty")}
          </p>
          <Link href="/shop" className="inline-flex min-h-10 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:-translate-y-0.5 hover:shadow-md active:scale-95">
            {t("orders.shopNow")}
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="hidden grid-cols-[1fr_1.4fr_1fr_1fr_auto] gap-4 px-4 text-xs font-semibold text-muted-foreground md:grid" aria-hidden="true">
            <span>{t("orders.number")}</span>
            <span>{t("orders.date")}</span>
            <span>{t("orders.status")}</span>
            <span>{t("orders.total")}</span>
            <span className="w-44" />
          </div>
          <ul className="space-y-3">
            {orders.map((order) => {
              const status = panelStatus(order.status);
              return (
                <li
                  key={order.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-2xl border bg-background p-3.5 transition duration-200 hover:border-brand-orange/40 hover:shadow-md sm:p-4 md:grid-cols-[1fr_1.4fr_1fr_1fr_auto] md:gap-x-4"
                  data-testid="account-order-row"
                >
                  <span className="min-w-0 font-extrabold">
                    <span className="text-xs font-normal text-muted-foreground md:hidden">{t("orders.number")}: </span>
                    {orderNumberDisplay(order.orderNumber, locale)}
                  </span>
                  <span className="col-span-2 text-sm text-muted-foreground max-md:order-3 md:col-span-1">{orderDateTime(order.placedAt, locale)}</span>
                  <span className="text-end max-md:order-2 md:text-start">
                    <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${STATUS_TONE[status]}`} data-testid="account-order-status">
                      {t(`status.${status}`)}
                    </span>
                  </span>
                  <span className="col-span-2 text-sm font-semibold max-md:order-4 md:col-span-1">{formatMoney(order.grandTotal, { locale, unit })}</span>
                  <span className="col-span-2 flex flex-wrap max-md:order-5 max-md:border-t max-md:pt-3 md:col-span-1 md:w-44 md:justify-end [&>button]:max-md:w-full [&>button]:max-md:justify-center">
                    <OrderDetailsButton orderNumber={order.orderNumber.toString()} />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <div className="pb-12">
      <div className="bg-brand-charcoal text-brand-offwhite">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pb-12 pt-6 sm:gap-4 sm:pb-14 sm:pt-8">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-orange text-xl sm:size-14 sm:text-2xl font-extrabold text-white shadow-lg shadow-brand-orange/30">
            {name ? name.trim().charAt(0) : svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>)}
          </span>
          <div className="min-w-0 space-y-1">
            <h1 className="truncate text-xl font-extrabold sm:text-3xl" data-testid="account-heading">
              {name ? t("greeting", { name }) : t("greetingNoName")}
            </h1>
            <p className="text-sm text-brand-silver">
              <span dir="ltr">{mobile}</span>
              <span className="mx-2 hidden opacity-50 sm:inline">|</span>
              <span className="hidden sm:inline">{t("intro")}</span>
            </p>
          </div>
        </div>
      </div>
      <div className="mx-auto -mt-7 max-w-6xl px-3 sm:-mt-8 sm:px-4">
        <AccountPanel
          menuLabel={t("menuLabel")}
          sections={[
            { id: "profile", label: t("tabs.profile"), hint: t("tabs.profileHint"), icon: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>), content: profileSection },
            {
              id: "orders",
              label: t("tabs.orders"),
              hint: t("tabs.ordersHint"),
              icon: svg(<><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-3-2-2 2-2-2-2 2-2-2-3 2V4.5a1 1 0 0 1 1-1Z" /><path d="M9 8.5h6M9 12.5h6" /></>),
              content: ordersSection,
            },
          ]}
          footer={
            <form action={customerLogoutAction} className="h-full">
              <input type="hidden" name="locale" value={locale} />
              <button
                type="submit"
                className="group flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-destructive/30 bg-card px-1.5 py-3 text-center font-bold text-destructive transition duration-300 hover:-translate-y-0.5 hover:border-destructive hover:bg-destructive hover:text-white hover:shadow-lg hover:shadow-destructive/20 focus-visible:outline-2 focus-visible:outline-destructive active:scale-[0.97] lg:flex-row lg:justify-start lg:gap-3 lg:p-4 lg:text-start"
                data-testid="account-logout"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 transition duration-300 group-hover:bg-white/20 lg:size-11">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5.5 transition-transform duration-300 group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
                    <path d="M15 8l4 4-4 4M19 12H9" />
                  </svg>
                </span>
                <span className="max-w-full truncate text-xs sm:text-sm lg:text-base">{t("tabs.logout")}</span>
              </button>
            </form>
          }
        />
      </div>
    </div>
  );
}
