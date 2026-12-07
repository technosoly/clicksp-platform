import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { AuthzError } from "@/modules/rbac/service/authorize";
import { handlePageView } from "@/modules/visits/api/page-view";
import { VISIT_RETENTION_DAYS } from "@/modules/visits/domain/retention";
import { purgeOldVisits, recordPageView, visitsReport } from "@/modules/visits/service/visits";
import { actorFor, q } from "./admin-actors";

const clean = () => q("DELETE FROM visit_hits; DELETE FROM visit_daily_stats");
beforeAll(clean);
afterAll(async () => {
  await clean();
  await prisma().$disconnect();
});

const own = ["localhost"];
const at = (iso: string) => new Date(iso);
const view = (visitorId: string, path: string, referrer: string | null, when: string, ip = "203.0.113.7", utmSource: string | null = null) =>
  recordPageView({ visitorId, path, referrer, utmSource, ipAddress: ip, ownHosts: own }, at(when));

const A = "0193b000-0000-7000-8000-00000000000a";
const B = "0193b000-0000-7000-8000-00000000000b";

describe("visit statistics", () => {
  it("counts visits and page views by day and source, with the IP of each visit", async () => {
    await view(B, "/fa/about", "http://localhost/fa/p/x", "2026-12-01T06:00:00Z"); // earlier this month, last week
    // Sunday 6 Dec 2026 (15 Azar 1405), Tehran time.
    await view(A, "/fa", "https://www.google.com/", "2026-12-06T06:00:00Z");
    await view(A, "/fa/shop", "http://localhost/fa", "2026-12-06T06:05:00Z");
    await view(A, "/fa/cart", "http://localhost/fa/shop", "2026-12-06T07:00:00Z"); // 55 minutes idle: a new, direct visit
    await view(B, "/fa/p/x", null, "2026-12-06T06:10:00Z", "2001:db8::1", "instagram");
    expect(await view(B, "/fa/admin", null, "2026-12-06T06:20:00Z")).toBe("ignored");

    const admin = await actorFor("super_admin");
    const report = await visitsReport(admin, {}, at("2026-12-06T12:00:00Z"));
    expect(report.totals.today).toEqual({ visits: 3, pageViews: 4 });
    expect(report.totals.week).toEqual({ visits: 3, pageViews: 4 });
    expect(report.totals.month).toEqual({ visits: 4, pageViews: 5 });
    expect(report.totals.year).toEqual({ visits: 4, pageViews: 5 });
    expect(report.period).toBe("month");
    expect(report.sources).toEqual(
      expect.arrayContaining([
        { source: "direct", visits: 2, pageViews: 2 },
        { source: "google", visits: 1, pageViews: 2 },
        { source: "instagram", visits: 1, pageViews: 1 },
      ]),
    );
    expect(report.days[0]).toEqual({ day: "2026-12-06", visits: 3, pageViews: 4 });
    expect(report.days).toHaveLength(30);

    expect(report.log.total).toBe(4);
    expect(report.log.rows[0]).toMatchObject({ source: "direct", path: "/fa/cart", ipAddress: "203.0.113.7" });
    expect(report.log.rows.map((r) => r.source)).toEqual(["direct", "instagram", "google", "direct"]);
    expect(report.log.rows.find((r) => r.source === "google")).toMatchObject({ referrerHost: "google.com", path: "/fa" });
    expect(report.log.rows.find((r) => r.source === "instagram")?.ipAddress).toBe("2001:db8::1");

    const filtered = await visitsReport(admin, { source: "google", period: "today" }, at("2026-12-06T12:00:00Z"));
    expect(filtered.log.rows).toHaveLength(1);
    expect(filtered.period).toBe("today");
    const [audit] = await q<{ after: { source: string } }>("SELECT after FROM audit_logs WHERE action = 'visits.log_viewed' AND actor_user_id = $1 ORDER BY seq DESC LIMIT 1", [admin.userId]);
    expect(audit?.after.source).toBe("google");
  });

  it("Super Admin only by default; Business Admin and Store Staff are refused", async () => {
    await expect(visitsReport(await actorFor("business_admin"), {})).rejects.toBeInstanceOf(AuthzError);
    await expect(visitsReport(await actorFor("store_staff"), {})).rejects.toBeInstanceOf(AuthzError);
  });

  it("deletes raw log rows (IPs) past the retention period and keeps the daily totals", async () => {
    const before = await q<{ n: string }>("SELECT count(*) AS n FROM visit_daily_stats");
    const { deleted } = await purgeOldVisits(new Date(at("2026-12-01T07:00:00Z").getTime() + VISIT_RETENTION_DAYS * 86_400_000));
    expect(deleted).toBe(1);
    expect(await q("SELECT 1 FROM visit_hits WHERE occurred_at < '2026-12-01T07:00:00Z'")).toHaveLength(0);
    expect(await q("SELECT 1 FROM visit_hits")).toHaveLength(4);
    expect(await q<{ n: string }>("SELECT count(*) AS n FROM visit_daily_stats")).toEqual(before);
  });
});

describe("POST /api/visits", () => {
  const browser = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
  const post = (headers: Record<string, string>, body: unknown = { path: "/fa/contact", referrer: "https://t.me/x" }) =>
    handlePageView(new Request("http://localhost/api/visits", { method: "POST", headers: { "user-agent": browser, "sec-fetch-site": "same-origin", "x-real-ip": "198.51.100.9", ...headers }, body: JSON.stringify(body) }));
  const count = async () => Number((await q<{ n: string }>("SELECT count(*) AS n FROM visit_hits WHERE path = '/fa/contact'"))[0]!.n);

  it("records a store page view and gives the browser a visitor cookie", async () => {
    const res = await post({});
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/^clicksp_vid=[0-9a-f-]{36}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax/);
    const [row] = await q<{ source: string; ip_address: string }>("SELECT source, host(ip_address) AS ip_address FROM visit_hits WHERE path = '/fa/contact'");
    expect(row).toEqual({ source: "telegram", ip_address: "198.51.100.9" });
  });

  it("ignores other sites and malformed bodies (still 204)", async () => {
    const n = await count();
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(204);
    expect((await post({}, { path: 42 })).status).toBe(204);
    expect(await count()).toBe(n);
  });

  it("logs bots flagged, outside the daily totals, and keeps the browser details", async () => {
    const before = await q<{ n: string }>("SELECT coalesce(sum(page_views), 0) AS n FROM visit_daily_stats");
    await post({ "user-agent": "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)" }, { path: "/fa/bot-page" });
    await post({}, { path: "/fa/human-page", referrer: null, screen: "390x844", lang: "fa-IR", model: "SM-A515F", osVersion: "14.0.0", notFound: true });
    const rows = await q<{ path: string; is_bot: boolean; device: string | null; os: string | null; device_model: string | null; screen: string | null; language: string | null; not_found: boolean }>(
      "SELECT path, is_bot, device, os, device_model, screen, language, not_found FROM visit_hits WHERE path IN ('/fa/bot-page', '/fa/human-page') ORDER BY path",
    );
    expect(rows).toEqual([
      { path: "/fa/bot-page", is_bot: true, device: null, os: null, device_model: null, screen: null, language: null, not_found: false },
      { path: "/fa/human-page", is_bot: false, device: "mobile", os: "Android 14", device_model: "SM-A515F", screen: "390x844", language: "fa-IR", not_found: true },
    ]);
    const after = await q<{ n: string }>("SELECT coalesce(sum(page_views), 0) AS n FROM visit_daily_stats");
    expect(Number(after[0]!.n)).toBe(Number(before[0]!.n) + 1);
  });
});

describe("flood limit key", () => {
  it("groups IPv6 by /64 and keeps IPv4 per address", async () => {
    const { limitKey } = await import("@/modules/visits/api/page-view");
    expect(limitKey("2001:db8:aa:bb::1")).toBe(limitKey("2001:0db8:00aa:00bb:ffff::9"));
    expect(limitKey("2001:db8:aa:bb::1")).toBe("2001:db8:aa:bb::/64");
    expect(limitKey("::1")).toBe("0:0:0:0::/64");
    expect(limitKey("198.51.100.9")).toBe("198.51.100.9");
  });
});
