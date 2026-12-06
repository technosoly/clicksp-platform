import type { DbClient } from "@/lib/db";

/** The visitor's latest page view, to tell whether a visit is still going on. */
export async function lastHitOf(client: DbClient, visitorId: string) {
  return client.visitHit.findFirst({ where: { visitorId }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true, source: true } });
}

export interface NewHit {
  occurredAt: Date;
  visitorId: string;
  visitStart: boolean;
  source: string;
  referrerHost: string | null;
  path: string;
  ipAddress: string | null;
}

/** Logs the page view and adds it to its Tehran day's totals (one transaction, run by the caller). */
export async function insertHit(client: DbClient, hit: NewHit): Promise<void> {
  await client.visitHit.create({ data: hit });
  const visits = hit.visitStart ? 1 : 0;
  await client.$executeRaw`
    INSERT INTO visit_daily_stats (day, source, visits, page_views)
    VALUES ((${hit.occurredAt}::timestamptz AT TIME ZONE 'Asia/Tehran')::date, ${hit.source}, ${visits}, 1)
    ON CONFLICT (day, source) DO UPDATE
      SET visits = visit_daily_stats.visits + EXCLUDED.visits,
          page_views = visit_daily_stats.page_views + 1`;
}

/** Visits and page views by source between two Tehran days (inclusive). */
export async function totalsBySource(client: DbClient, from: string, to: string) {
  const rows = await client.visitDailyStat.groupBy({
    by: ["source"],
    where: { day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
    _sum: { visits: true, pageViews: true },
  });
  return rows.map((r) => ({ source: r.source, visits: r._sum.visits ?? 0, pageViews: r._sum.pageViews ?? 0 }));
}

/** Visits and page views per day between two Tehran days (inclusive); days without visits are absent. */
export async function totalsByDay(client: DbClient, from: string, to: string) {
  const rows = await client.visitDailyStat.groupBy({
    by: ["day"],
    where: { day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
    _sum: { visits: true, pageViews: true },
  });
  return rows.map((r) => ({ day: r.day.toISOString().slice(0, 10), visits: r._sum.visits ?? 0, pageViews: r._sum.pageViews ?? 0 }));
}

/** The visit log: the first page of each visit, newest first. */
export async function listVisitStarts(client: DbClient, filter: { source: string | null; page: number; pageSize: number }) {
  const where = { visitStart: true, ...(filter.source ? { source: filter.source } : {}) };
  const [rows, total] = await Promise.all([
    client.visitHit.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      skip: (filter.page - 1) * filter.pageSize,
      take: filter.pageSize,
      select: { id: true, occurredAt: true, ipAddress: true, source: true, referrerHost: true, path: true },
    }),
    client.visitHit.count({ where }),
  ]);
  return { rows, total };
}

/** Deletes raw log rows older than the cutoff; the daily totals stay. */
export async function deleteHitsBefore(client: DbClient, cutoff: Date): Promise<number> {
  const { count } = await client.visitHit.deleteMany({ where: { occurredAt: { lt: cutoff } } });
  return count;
}
