import type { DbClient } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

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
  userAgent?: string | null;
  isBot?: boolean;
  isTeam?: boolean;
  notFound?: boolean;
  device?: string | null;
  os?: string | null;
  browser?: string | null;
  deviceModel?: string | null;
  screen?: string | null;
  language?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  isp?: string | null;
}

/**
 * Logs the page view and adds it to its Tehran day's totals (one transaction,
 * run by the caller). Bots and the team's own page views are only logged.
 */
export async function insertHit(client: DbClient, hit: NewHit): Promise<void> {
  await client.visitHit.create({ data: hit });
  if (hit.isBot || hit.isTeam) return;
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

/** people: neither bots nor the team (the default); team: signed-in admins; bots: crawlers and automation. */
export type VisitAudience = "people" | "team" | "bots" | "all";

const audienceSql = (who: VisitAudience) =>
  who === "people" ? Prisma.sql`AND NOT s.is_bot AND NOT s.is_team` : who === "team" ? Prisma.sql`AND s.is_team AND NOT s.is_bot` : who === "bots" ? Prisma.sql`AND s.is_bot` : Prisma.empty;

export interface VisitLogRow {
  id: string;
  occurredAt: Date;
  visitorId: string;
  ipAddress: string | null;
  source: string;
  referrerHost: string | null;
  path: string;
  notFound: boolean;
  userAgent: string | null;
  isBot: boolean;
  isTeam: boolean;
  device: string | null;
  os: string | null;
  browser: string | null;
  deviceModel: string | null;
  screen: string | null;
  language: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
  /** Pages viewed in this visit, and the time of the last one. */
  pages: number;
  lastAt: Date;
  /** How many earlier visits this visitor (same browser cookie) made, within the retention period. */
  earlierVisits: number;
  /** The pages of the visit in order (at most 30). */
  trail: { path: string; at: string; notFound: boolean }[];
}

/**
 * The visit log: the first page of each visit, newest first, with the pages
 * that followed it (until the visitor's next visit) and their earlier visits.
 */
export async function listVisitStarts(client: DbClient, filter: { source: string | null; who: VisitAudience; page: number; pageSize: number }) {
  const where = Prisma.sql`s.visit_start ${filter.source ? Prisma.sql`AND s.source = ${filter.source}` : Prisma.empty} ${audienceSql(filter.who)}`;
  const [rows, counted] = await Promise.all([
    client.$queryRaw<VisitLogRow[]>`
      SELECT s.id, s.occurred_at AS "occurredAt", s.visitor_id AS "visitorId", host(s.ip_address) AS "ipAddress",
             s.source, s.referrer_host AS "referrerHost", s.path, s.not_found AS "notFound", s.user_agent AS "userAgent",
             s.is_bot AS "isBot", s.is_team AS "isTeam", s.device, s.os, s.browser, s.device_model AS "deviceModel",
             s.screen, s.language, s.country, s.region, s.city, s.isp,
             v.pages, v.last_at AS "lastAt", v.trail,
             (SELECT count(*)::int FROM visit_hits e WHERE e.visitor_id = s.visitor_id AND e.visit_start AND e.occurred_at < s.occurred_at) AS "earlierVisits"
      FROM visit_hits s
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS pages, max(h.occurred_at) AS last_at,
               (SELECT coalesce(json_agg(json_build_object('path', t.path, 'at', t.occurred_at, 'notFound', t.not_found) ORDER BY t.occurred_at), '[]'::json)
                FROM (SELECT path, occurred_at, not_found FROM visit_hits h2
                      WHERE h2.visitor_id = s.visitor_id AND h2.occurred_at >= s.occurred_at
                        AND h2.occurred_at < coalesce((SELECT min(n.occurred_at) FROM visit_hits n WHERE n.visitor_id = s.visitor_id AND n.visit_start AND n.occurred_at > s.occurred_at), 'infinity')
                      ORDER BY occurred_at LIMIT 30) t) AS trail
        FROM visit_hits h
        WHERE h.visitor_id = s.visitor_id AND h.occurred_at >= s.occurred_at
          AND h.occurred_at < coalesce((SELECT min(n.occurred_at) FROM visit_hits n WHERE n.visitor_id = s.visitor_id AND n.visit_start AND n.occurred_at > s.occurred_at), 'infinity')
      ) v
      WHERE ${where}
      ORDER BY s.occurred_at DESC
      LIMIT ${filter.pageSize} OFFSET ${(filter.page - 1) * filter.pageSize}`,
    client.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM visit_hits s WHERE ${where}`,
  ]);
  return { rows, total: counted[0]?.n ?? 0 };
}

/** Visits since a Tehran day that are not in the totals: the team's own and bots (raw log only, so within the retention period). */
export async function flaggedVisitCounts(client: DbClient, fromDay: string) {
  const [row] = await client.$queryRaw<{ team: number; bots: number }[]>`
    SELECT count(*) FILTER (WHERE is_team AND NOT is_bot)::int AS team, count(*) FILTER (WHERE is_bot)::int AS bots
    FROM visit_hits
    WHERE visit_start AND occurred_at >= (${fromDay}::date::timestamp AT TIME ZONE 'Asia/Tehran')`;
  return { team: row?.team ?? 0, bots: row?.bots ?? 0 };
}

/** Deletes raw log rows older than the cutoff; the daily totals stay. */
export async function deleteHitsBefore(client: DbClient, cutoff: Date): Promise<number> {
  const { count } = await client.visitHit.deleteMany({ where: { occurredAt: { lt: cutoff } } });
  return count;
}
