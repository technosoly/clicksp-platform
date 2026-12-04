import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge, Card, PageHeader } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isLocale } from "@/lib/i18n/config";
import { formatDate } from "@/lib/i18n/dates";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { adminPage } from "@/modules/identity/api/admin-page";
import { listCustomersForAdmin } from "@/modules/identity/service/customers";

/** Iranian mobile in the local form people read (0912 123 4567). */
function localPhone(e164: string | null): string {
  if (!e164) return "—";
  const local = e164.startsWith("+98") ? `0${e164.slice(3)}` : e164;
  return local.length === 11 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : local;
}

export default async function AdminCustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : undefined);
  const { data } = await adminPage(locale, (actor) => listCustomersForAdmin(actor, { q: one("q"), page: one("page") }), "/admin/customers");
  const t = await getTranslations("AdminCustomers");
  const loc = isLocale(locale) ? locale : "fa";
  const pageHref = (page: number) => `/admin/customers?${new URLSearchParams({ ...(data.q ? { q: data.q } : {}), page: String(page) }).toString()}`;

  return (
    <>
      <PageHeader title={t("title")} description={t("intro", { count: formatCount(data.total, loc) })} testId="admin-customers-heading" />
      <Card>
        <form method="get" className="flex gap-2" role="search">
          <Input name="q" defaultValue={data.q} placeholder={t("search")} aria-label={t("search")} maxLength={60} />
          <Button type="submit" variant="secondary">
            {t("searchButton")}
          </Button>
        </form>
      </Card>
      <Card>
        {data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="admin-customers-empty">
            {t("empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="admin-customers-table">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-2 py-2 text-start font-medium">{t("name")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("phone")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("joined")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("lastLogin")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("status")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("orders")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((c) => {
                  const name = [c.firstName, c.lastName].filter(Boolean).join(" ") || c.name;
                  return (
                    <tr key={c.id} className="border-b last:border-0" data-testid="admin-customer-row">
                      <td className="px-2 py-2">{name || <span className="text-muted-foreground">{t("noName")}</span>}</td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span dir="ltr">{localPhone(c.phoneNumber)}</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">{formatDate(c.createdAt, loc, { dateStyle: "medium" })}</td>
                      <td className="whitespace-nowrap px-2 py-2">{c.lastLoginAt ? formatDate(c.lastLoginAt, loc, { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                      <td className="px-2 py-2">
                        <Badge tone={c.status === "active" ? "success" : "danger"}>{t(`statuses.${c.status === "active" ? "active" : "inactive"}`)}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <Link href={`/admin/orders?customer=${c.id}`} className="font-semibold text-brand-orange-strong hover:underline" data-testid="admin-customer-orders">
                          {t("orders")}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.page > 1 || data.hasMore ? (
          <nav className="mt-4 flex justify-between text-sm">
            {data.page > 1 ? <Link href={pageHref(data.page - 1)}>{t("previous")}</Link> : <span />}
            {data.hasMore ? <Link href={pageHref(data.page + 1)}>{t("next")}</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}
