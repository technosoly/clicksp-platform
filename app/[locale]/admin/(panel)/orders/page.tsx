import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge, Card, PageHeader } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { adminPage } from "@/modules/identity/api/admin-page";
import { ORDER_STATUSES, ordersForAdmin } from "@/modules/sales/service/orders-admin";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

/** Only four states are used now: an order left in processing reads as paid, a delivered one as shipped. */
const shownStatus = (status: string) => (status === "processing" ? "paid" : status === "delivered" ? "shipped" : status);

/** Iranian mobile in the local form people read (0912 123 4567). */
function localPhone(e164: string): string {
  const local = e164.startsWith("+98") ? `0${e164.slice(3)}` : e164;
  return local.length === 11 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : local;
}

/** Customer orders: number, customer, delivery and total, with search by number, name or mobile. */
export default async function AdminOrdersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = raw === "en" ? "en" : "fa";
  const sp = await searchParams;
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : undefined);
  const customerId = one("customer");
  const { data } = await adminPage(raw, (actor) => ordersForAdmin(actor, one("status") ?? null, { q: one("q"), customerId }), "/admin/orders");
  const [t, s, d, unit] = await Promise.all([getTranslations("AdminOrders"), getTranslations("Orders.status"), getTranslations("Delivery"), getDisplayUnit()]);
  const date = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-ca-persian" : "en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });
  const number = (n: bigint) => formatCount(Number(n), locale).replace(/[٬,]/g, "");
  const href = (status: string | null) => {
    const query = new URLSearchParams({ ...(status ? { status } : {}), ...(data.q ? { q: data.q } : {}), ...(customerId ? { customer: customerId } : {}) }).toString();
    return query ? `/admin/orders?${query}` : "/admin/orders";
  };
  const customerName = customerId ? data.rows[0]?.customerName : undefined;

  return (
    <>
      <PageHeader
        title={customerName ? t("customerOrders", { name: customerName }) : t("title")}
        description={t("intro")}
        testId="admin-orders-heading"
        actions={
          customerId ? (
            <Link href="/admin/orders" className="text-sm underline">
              {t("allCustomers")}
            </Link>
          ) : undefined
        }
      />
      <Card>
        <form method="get" className="flex flex-wrap gap-2" role="search">
          {data.status ? <input type="hidden" name="status" value={data.status} /> : null}
          {customerId ? <input type="hidden" name="customer" value={customerId} /> : null}
          <Input name="q" defaultValue={data.q} placeholder={t("search")} aria-label={t("search")} maxLength={60} className="min-w-0 flex-1" data-testid="admin-orders-search" />
          <Button type="submit" variant="secondary">
            {t("searchButton")}
          </Button>
          {data.q ? (
            <Link href={customerId ? `/admin/orders?customer=${customerId}` : "/admin/orders"} className="self-center text-sm underline">
              {t("clearSearch")}
            </Link>
          ) : null}
        </form>
        <nav className="mt-3 flex flex-wrap gap-1.5 text-sm" aria-label={t("filter")}>
          <Link href={href(null)} className={`rounded-md border px-2.5 py-1 ${data.status === null ? "bg-accent font-semibold" : ""}`}>
            {t("all")}
          </Link>
          {ORDER_STATUSES.map((st) => (
            <Link key={st} href={href(st)} className={`rounded-md border px-2.5 py-1 ${data.status === st ? "bg-accent font-semibold" : ""}`}>
              {s(st)}
            </Link>
          ))}
        </nav>
      </Card>
      <Card>
        {data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="admin-orders-empty">
            {t("empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="admin-orders-list">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-2 py-2 text-start font-medium">{t("columns.number")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.customer")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.phone")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.delivery")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.total")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.status")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("columns.date")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((o) => (
                  <tr key={o.id} className="border-b last:border-0" data-testid="admin-order-row">
                    <td className="whitespace-nowrap px-2 py-2">
                      <Link href={`/admin/orders/${o.orderNumber}`} className="font-semibold text-brand-orange-strong hover:underline">
                        {number(o.orderNumber)}
                      </Link>
                    </td>
                    <td className="px-2 py-2">
                      {o.userId && !customerId ? (
                        <Link href={`/admin/orders?customer=${o.userId}`} className="hover:underline">
                          {o.customerName}
                        </Link>
                      ) : (
                        o.customerName
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      <span dir="ltr">{localPhone(o.customerPhone)}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">{o.deliveryMethod ? d(`methods.${o.deliveryMethod}`) : "—"}</td>
                    <td className="whitespace-nowrap px-2 py-2 font-semibold" data-testid="admin-order-total-cell">
                      {formatMoney(o.grandTotal, { locale, unit })}
                    </td>
                    <td className="px-2 py-2">
                      <Badge tone={o.status === "cancelled" ? "danger" : o.status === "pending_payment" ? "orange" : o.status === "paid" || o.status === "processing" ? "brand" : "success"}>{s(shownStatus(o.status))}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">{date.format(o.placedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.limited ? <p className="mt-2 text-xs text-muted-foreground">{t("limited")}</p> : null}
      </Card>
    </>
  );
}
