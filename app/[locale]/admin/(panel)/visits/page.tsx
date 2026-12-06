import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Badge, Card, PageHeader } from "@/components/admin/admin-ui";
import { isLocale } from "@/lib/i18n/config";
import { formatDate } from "@/lib/i18n/dates";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { adminPage } from "@/modules/identity/api/admin-page";
import { PERIODS, type PeriodKey } from "@/modules/visits/domain/periods";
import { visitsReport } from "@/modules/visits/service/visits";

export default async function AdminVisitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string; source?: string; page?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const { data } = await adminPage(locale, (actor) => visitsReport(actor, query), "/admin/visits");
  const t = await getTranslations("AdminVisits");
  const format = await getFormatter();
  const loc = isLocale(locale) ? locale : "fa";
  const n = (value: number) => format.number(value);
  const sourceLabel = (key: string) => (t.has(`source.${key}`) ? t(`source.${key}`) : key);
  const day = (iso: string) => formatDate(new Date(`${iso}T12:00:00+03:30`), loc, { weekday: "short", day: "numeric", month: "long" });
  const when = (d: Date) => formatDate(d, loc, { dateStyle: "short", timeStyle: "short" });

  const href = (changes: { period?: PeriodKey; source?: string | null; page?: number }) => {
    const p = new URLSearchParams();
    const period = changes.period ?? data.period;
    const source = changes.source === undefined ? data.log.source : changes.source;
    if (period !== "month") p.set("period", period);
    if (source) p.set("source", source);
    if (changes.page && changes.page > 1) p.set("page", String(changes.page));
    const qs = p.toString();
    return `/admin/visits${qs ? `?${qs}` : ""}`;
  };
  const maxSource = Math.max(1, ...data.sources.map((s) => s.visits));
  const maxDay = Math.max(1, ...data.days.map((d) => d.visits));
  const pages = Math.max(1, Math.ceil(data.log.total / data.log.pageSize));

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} testId="admin-visits-heading" />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="visit-totals">
        {PERIODS.map((key) => (
          <div key={key} className="rounded-xl border bg-card p-4" data-testid={`visit-total-${key}`}>
            <p className="text-sm text-muted-foreground">{t(`period.${key}`)}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{n(data.totals[key].visits)}</p>
            <p className="text-xs text-muted-foreground">{t("visitsAndViews", { views: n(data.totals[key].pageViews) })}</p>
          </div>
        ))}
      </section>

      <Card title={t("sourcesTitle")} description={t("sourcesHelp")} testId="visit-sources">
        <nav className="mb-4 flex flex-wrap gap-2" aria-label={t("periodTabs")}>
          {PERIODS.map((key) => (
            <Link
              key={key}
              href={href({ period: key, page: 1 })}
              aria-current={data.period === key ? "page" : undefined}
              className={cn("rounded-full border px-3 py-1 text-sm", data.period === key ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card")}
            >
              {t(`period.${key}`)}
            </Link>
          ))}
        </nav>
        {data.sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="space-y-2.5">
            {data.sources.map((row) => (
              <li key={row.source}>
                <Link href={href({ source: row.source, page: 1 })} className="block rounded-lg px-2 py-1.5 hover:bg-accent/40">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{sourceLabel(row.source)}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {t("visitsAndViewsShort", { visits: n(row.visits), views: n(row.pageViews) })}
                    </span>
                  </span>
                  <span className="mt-1 block h-1.5 rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-brand-orange" style={{ width: `${Math.max(2, (row.visits / maxSource) * 100)}%` }} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("dailyTitle")} testId="visit-days">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1.5 text-start font-medium">{t("day")}</th>
              <th className="w-1/2 py-1.5 font-medium" />
              <th className="py-1.5 text-end font-medium">{t("visits")}</th>
              <th className="py-1.5 text-end font-medium">{t("pageViews")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.days.map((row) => (
              <tr key={row.day}>
                <td className="whitespace-nowrap py-1.5 pe-3">{day(row.day)}</td>
                <td className="py-1.5">
                  <span className="block h-1.5 rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-brand-orange" style={{ width: `${(row.visits / maxDay) * 100}%` }} />
                  </span>
                </td>
                <td className="py-1.5 ps-3 text-end tabular-nums">{n(row.visits)}</td>
                <td className="py-1.5 ps-3 text-end tabular-nums text-muted-foreground">{n(row.pageViews)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title={t("logTitle")} description={t("logHelp", { days: n(data.retentionDays) })} testId="visit-log">
        {data.log.source ? (
          <p className="mb-3 flex items-center gap-2 text-sm">
            <Badge tone="orange">{sourceLabel(data.log.source)}</Badge>
            <Link href={href({ source: null, page: 1 })} className="text-brand-orange-strong underline">
              {t("showAll")}
            </Link>
          </p>
        ) : null}
        {data.log.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm" data-testid="visit-log-table">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 text-start font-medium">{t("time")}</th>
                  <th className="py-2 text-start font-medium">{t("ip")}</th>
                  <th className="py-2 text-start font-medium">{t("sourceColumn")}</th>
                  <th className="py-2 text-start font-medium">{t("landing")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.log.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap py-2 pe-3 text-xs text-muted-foreground">{when(row.occurredAt)}</td>
                    <td className="py-2 pe-3 font-mono text-xs" dir="ltr">
                      {row.ipAddress ?? "—"}
                    </td>
                    <td className="py-2 pe-3">
                      <Badge tone={row.source === "direct" ? "neutral" : "brand"}>{sourceLabel(row.source)}</Badge>
                      {row.referrerHost ? (
                        <span className="ms-2 text-xs text-muted-foreground" dir="ltr">
                          {row.referrerHost}
                        </span>
                      ) : null}
                    </td>
                    <td className="max-w-[16rem] truncate py-2 text-xs text-muted-foreground" dir="ltr">
                      {safeDecode(row.path)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 ? (
          <nav className="mt-4 flex items-center justify-between text-sm" aria-label={t("pagination")}>
            {data.log.page > 1 ? (
              <Link href={href({ page: data.log.page - 1 })} className="text-brand-orange-strong underline">
                {t("newer")}
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">{t("pageOf", { page: n(data.log.page), pages: n(pages) })}</span>
            {data.log.page < pages ? (
              <Link href={href({ page: data.log.page + 1 })} className="text-brand-orange-strong underline">
                {t("older")}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

/** Persian slugs arrive percent-encoded; show them readable. */
function safeDecode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
