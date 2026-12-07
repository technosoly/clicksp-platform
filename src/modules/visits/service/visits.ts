import "server-only";
import { db, transaction } from "@/lib/db";
import type { Actor } from "@/modules/rbac/domain/actor";
import { recordAudit } from "@/modules/audit/service/audit";
import { authorize } from "@/modules/rbac/service/authorize";
import { lastDays, periodRanges, PERIODS, type PeriodKey } from "../domain/periods";
import { VISIT_LOG_PAGE_SIZE, VISIT_RETENTION_DAYS } from "../domain/retention";
import { attributeHit, classifySource, isTrackedPath, isVisitSource, type VisitSource } from "../domain/source";
import { parseUserAgent } from "../domain/user-agent";
import { deleteHitsBefore, flaggedVisitCounts, insertHit, lastHitOf, listVisitStarts, totalsByDay, totalsBySource, type VisitAudience } from "../repo/visits-repo";
import { lookupGeo } from "./geo";

export interface PageViewInput {
  visitorId: string;
  path: string;
  referrer: string | null;
  utmSource: string | null;
  ipAddress: string | null;
  /** This site's host names: referrers from them are internal navigation. */
  ownHosts: readonly string[];
  userAgent?: string | null;
  /** Crawler or automated browser: logged, not counted in the totals. */
  isBot?: boolean;
  /** A signed-in admin (the owner or staff): logged, not counted in the totals. */
  isTeam?: boolean;
  notFound?: boolean;
  screen?: string | null;
  language?: string | null;
  hints?: { model?: string | null; platformVersion?: string | null };
}

/**
 * Records one store page view, reported by the store page itself (anonymous:
 * no actor). The route handler has already dropped bots, foreign origins and
 * flooding; this checks the path and works out the visit and its source.
 * Visits of one visitor are serialized so two quick pages can't both start one.
 */
export async function recordPageView(input: PageViewInput, now = new Date()): Promise<"recorded" | "ignored"> {
  if (!isTrackedPath(input.path)) return "ignored";
  const classified = classifySource({ referrer: input.referrer, utmSource: input.utmSource, ownHosts: input.ownHosts });
  const agent = parseUserAgent(input.userAgent ?? null, input.hints);
  const geo = await lookupGeo(input.ipAddress);
  await transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`visit:${input.visitorId}`}))`;
    const last = await lastHitOf(tx, input.visitorId);
    const hit = attributeHit(last, classified, now);
    await insertHit(tx, {
      occurredAt: now,
      visitorId: input.visitorId,
      path: input.path,
      ipAddress: input.ipAddress,
      ...hit,
      userAgent: input.userAgent?.slice(0, 500) ?? null,
      isBot: input.isBot === true,
      isTeam: input.isTeam === true,
      notFound: input.notFound === true,
      device: agent.device,
      os: agent.os?.slice(0, 40) ?? null,
      browser: agent.browser?.slice(0, 40) ?? null,
      deviceModel: agent.model,
      screen: input.screen ?? null,
      language: input.language ?? null,
      ...geo,
    });
  });
  return "recorded";
}

function pageOf(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}

export interface VisitTotals {
  visits: number;
  pageViews: number;
}

/**
 * The Visits area: totals for today, this week, this Jalali month and year,
 * the last 30 days, visits by source for the chosen period, and the visit log
 * of the retention period: per visit its time, IP, approximate place and
 * network, device, browser, source, landing page, pages viewed, time on the
 * site and whether the visitor came before. Bots and the team's own visits
 * are logged and flagged but kept out of the totals.
 */
const AUDIENCES: readonly VisitAudience[] = ["people", "team", "bots", "all"];

export async function visitsReport(actor: Actor, input: { period?: unknown; source?: unknown; page?: unknown; who?: unknown }, now = new Date()) {
  await authorize(actor, "visits.view");
  const client = db();
  const ranges = periodRanges(now);
  const period: PeriodKey = PERIODS.includes(input.period as PeriodKey) ? (input.period as PeriodKey) : "month";
  const source: VisitSource | null = typeof input.source === "string" && isVisitSource(input.source) ? input.source : null;
  const page = pageOf(input.page);
  const who: VisitAudience = AUDIENCES.includes(input.who as VisitAudience) ? (input.who as VisitAudience) : "people";
  const days = lastDays(now, 30);

  const [periodTotals, bySource, byDay, log, flagged] = await Promise.all([
    Promise.all(PERIODS.map(async (key) => {
      const rows = await totalsBySource(client, ranges[key].from, ranges[key].to);
      return [key, rows.reduce<VisitTotals>((sum, r) => ({ visits: sum.visits + r.visits, pageViews: sum.pageViews + r.pageViews }), { visits: 0, pageViews: 0 })] as const;
    })),
    totalsBySource(client, ranges[period].from, ranges[period].to),
    totalsByDay(client, days[0]!, days.at(-1)!),
    listVisitStarts(client, { source, who, page, pageSize: VISIT_LOG_PAGE_SIZE }),
    flaggedVisitCounts(client, ranges[period].from),
  ]);
  // Reading the visit log shows visitors' IP addresses (personal data): audited.
  await recordAudit(client, actor.meta, { actorUserId: actor.userId, action: "visits.log_viewed", entityType: "visit_hits", entityId: null, after: { source, page, who } });
  const dayMap = new Map(byDay.map((d) => [d.day, d]));

  return {
    totals: Object.fromEntries(periodTotals) as Record<PeriodKey, VisitTotals>,
    period,
    range: ranges[period],
    sources: bySource.filter((r) => r.visits > 0 || r.pageViews > 0).sort((a, b) => b.visits - a.visits || b.pageViews - a.pageViews),
    days: days.map((day) => ({ day, visits: dayMap.get(day)?.visits ?? 0, pageViews: dayMap.get(day)?.pageViews ?? 0 })).reverse(),
    log: { ...log, page, pageSize: VISIT_LOG_PAGE_SIZE, source, who },
    /** Visits left out of the totals in the chosen period: the team's own and bots. */
    flagged,
    retentionDays: VISIT_RETENTION_DAYS,
  };
}

/** Nightly job: drops raw log rows (with IPs) past the retention period. */
export async function purgeOldVisits(now = new Date()): Promise<{ deleted: number }> {
  const cutoff = new Date(now.getTime() - VISIT_RETENTION_DAYS * 86_400_000);
  return { deleted: await deleteHitsBefore(db(), cutoff) };
}
