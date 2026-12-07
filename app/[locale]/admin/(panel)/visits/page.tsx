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
  searchParams: Promise<{ period?: string; source?: string; page?: string; who?: string }>;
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
  const when = (d: Date) => formatDate(d, loc, { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const clock = (d: Date) => formatDate(d, loc, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const regionNames = new Intl.DisplayNames([loc], { type: "region" });
  const countryName = (code: string) => {
    try {
      return regionNames.of(code) ?? code;
    } catch {
      return code;
    }
  };
  const duration = (from: Date, to: Date) => {
    const seconds = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
    return seconds < 60 ? t("durationSeconds", { n: n(seconds) }) : t("durationMinutes", { n: n(Math.round(seconds / 60)) });
  };

  const href = (changes: { period?: PeriodKey; source?: string | null; page?: number; who?: string }) => {
    const p = new URLSearchParams();
    const period = changes.period ?? data.period;
    const source = changes.source === undefined ? data.log.source : changes.source;
    const who = changes.who ?? data.log.who;
    if (period !== "month") p.set("period", period);
    if (source) p.set("source", source);
    if (who !== "people") p.set("who", who);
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
        <nav className="mb-3 flex flex-wrap gap-2" aria-label={t("whoTabs")}>
          {(["people", "team", "bots", "all"] as const).map((key) => (
            <Link
              key={key}
              href={href({ who: key, page: 1 })}
              aria-current={data.log.who === key ? "page" : undefined}
              className={cn("rounded-full border px-3 py-1 text-sm", data.log.who === key ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card")}
            >
              {t(`who.${key}`)}
              {key === "team" || key === "bots" ? <span className="ms-1 tabular-nums opacity-75">({n(key === "team" ? data.flagged.team : data.flagged.bots)})</span> : null}
            </Link>
          ))}
        </nav>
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
            <table className="w-full min-w-[64rem] text-sm" data-testid="visit-log-table">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 text-start font-medium">{t("time")}</th>
                  <th className="py-2 text-start font-medium">{t("visitor")}</th>
                  <th className="py-2 text-start font-medium">{t("place")}</th>
                  <th className="py-2 text-start font-medium">{t("device")}</th>
                  <th className="py-2 text-start font-medium">{t("sourceColumn")}</th>
                  <th className="py-2 text-start font-medium">{t("landing")}</th>
                </tr>
              </thead>
              <tbody className="divide-y align-top">
                {data.log.rows.map((row) => (
                  <tr key={row.id} data-testid="visit-log-row">
                    <td className="whitespace-nowrap py-2 pe-3 text-xs">
                      <span className="block">{when(row.occurredAt)}</span>
                      <span className="block text-muted-foreground">
                        {t("pagesAndTime", { pages: n(row.pages), time: duration(row.occurredAt, row.lastAt) })}
                      </span>
                    </td>
                    <td className="py-2 pe-3 text-xs">
                      <span className="flex flex-wrap items-center gap-1">
                        <span className="font-mono" dir="ltr" title={t("visitorCodeHelp")}>
                          #{row.visitorId.replace(/-/g, "").slice(-6)}
                        </span>
                        {row.isBot ? <Badge tone="orange">{t("bot")}</Badge> : null}
                        {row.isTeam ? <Badge tone="neutral">{t("team")}</Badge> : null}
                        <Badge tone={row.earlierVisits > 0 ? "brand" : "neutral"}>
                          {row.earlierVisits > 0 ? t("returning", { n: n(row.earlierVisits + 1) }) : t("newVisitor")}
                        </Badge>
                      </span>
                      <span className="mt-1 block font-mono text-muted-foreground" dir="ltr">
                        {row.ipAddress ?? "—"}
                      </span>
                    </td>
                    <td className="py-2 pe-3 text-xs">
                      {row.country || row.city ? (
                        <span className="block">{[row.city, row.region !== row.city ? row.region : null, row.country ? countryName(row.country) : null].filter(Boolean).join(t("listSeparator"))}</span>
                      ) : (
                        <span className="block text-muted-foreground">—</span>
                      )}
                      {row.isp ? (
                        <span className="block text-muted-foreground" dir="ltr">
                          {row.isp}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pe-3 text-xs">
                      <span className="block">
                        {row.device ? t(`deviceType.${row.device as "mobile" | "tablet" | "desktop"}`) : "—"}
                        {row.deviceModel ? (
                          <span className="ms-1" dir="ltr">
                            ({row.deviceModel})
                          </span>
                        ) : null}
                      </span>
                      <span className="block text-muted-foreground" dir="ltr">
                        {[row.os, row.browser].filter(Boolean).join(" · ") || null}
                      </span>
                      <span className="block text-muted-foreground" dir="ltr">
                        {[row.screen, row.language].filter(Boolean).join(" · ") || null}
                      </span>
                    </td>
                    <td className="py-2 pe-3">
                      <Badge tone={row.source === "direct" ? "neutral" : "brand"}>{sourceLabel(row.source)}</Badge>
                      {row.referrerHost ? (
                        <span className="mt-1 block text-xs text-muted-foreground" dir="ltr">
                          {row.referrerHost}
                        </span>
                      ) : null}
                    </td>
                    <td className="max-w-[18rem] py-2 text-xs">
                      <span className="block truncate" dir="ltr">
                        {safeDecode(row.path)}
                      </span>
                      {row.notFound ? <Badge tone="orange">{t("notFound")}</Badge> : null}
                      <details className="mt-1">
                        <summary className="cursor-pointer text-brand-orange-strong">{t("details")}</summary>
                        <ol className="mt-1 space-y-0.5">
                          {row.trail.map((step, i) => (
                            <li key={i} className="flex gap-2">
                              <span className="shrink-0 tabular-nums text-muted-foreground">{clock(new Date(step.at))}</span>
                              <span className="truncate" dir="ltr">
                                {safeDecode(step.path)}
                              </span>
                              {step.notFound ? <span className="shrink-0 text-brand-orange-strong">{t("notFound")}</span> : null}
                            </li>
                          ))}
                        </ol>
                        {row.userAgent ? (
                          <p className="mt-1 break-all font-mono text-[0.7rem] text-muted-foreground" dir="ltr">
                            {row.userAgent}
                          </p>
                        ) : null}
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {t("geoCredit")}{" "}
          <a href="https://db-ip.com" className="underline" rel="noopener noreferrer" target="_blank">
            {t("geoCreditLink")}
          </a>
        </p>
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
