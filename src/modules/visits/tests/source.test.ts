import { describe, expect, it } from "vitest";
import { attributeHit, classifySource, isBot, isTrackedPath, VISIT_IDLE_MS } from "../domain/source";

const own = ["clicksp.ir"];
const c = (referrer: string | null, utmSource: string | null = null) => classifySource({ referrer, utmSource, ownHosts: own });

describe("classifySource", () => {
  it("names search engines, social apps and Iranian sites", () => {
    expect(c("https://www.google.com/").source).toBe("google");
    expect(c("https://www.google.co.uk/search?q=x").source).toBe("google");
    expect(c("https://l.instagram.com/?u=x").source).toBe("instagram");
    expect(c("https://t.me/somechannel").source).toBe("telegram");
    expect(c("https://torob.com/p/123").source).toBe("torob");
    expect(c("https://t.co/abc").source).toBe("x");
    expect(c("android-app://org.telegram.messenger/").source).toBe("telegram");
    expect(c("android-app://com.google.android.googlequicksearchbox/").source).toBe("google");
    expect(c("android-app://com.google.android.gm/")).toEqual({ source: "gmail", host: "com.google.android.gm" });
    expect(c("https://mail.google.com/").source).toBe("gmail");
    expect(c("android-app://com.google.android.apps.messaging/")).toEqual({ source: "other", host: "com.google.android.apps.messaging" });
  });

  it("keeps the site name of other referrers", () => {
    expect(c("https://www.motor-forum.ir/thread/1")).toEqual({ source: "other", host: "motor-forum.ir" });
    expect(c("https://evilgoogle.com/").source).toBe("other");
  });

  it("no or unreadable referrer is direct; this site's own pages are internal", () => {
    expect(c(null)).toEqual({ source: "direct", host: null });
    expect(c("not a url").source).toBe("direct");
    expect(c("https://www.clicksp.ir/fa/shop").source).toBe("internal");
  });

  it("utm_source on the landing link wins over the referrer", () => {
    expect(c(null, "instagram").source).toBe("instagram");
    expect(c(null, "IG").source).toBe("instagram");
    expect(c("https://www.google.com/", "telegram").source).toBe("telegram");
    expect(c(null, "newsletter")).toEqual({ source: "other", host: "newsletter" });
    expect(c(null, "<script>").source).toBe("direct");
  });
});

describe("attributeHit", () => {
  const now = new Date("2026-12-06T10:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("the first page view of a visitor starts a visit with its source", () => {
    expect(attributeHit(null, c("https://www.google.com/"), now)).toEqual({ visitStart: true, source: "google", referrerHost: "google.com" });
  });

  it("pages inside a visit keep the visit's source", () => {
    expect(attributeHit({ occurredAt: ago(60_000), source: "instagram" }, c("https://clicksp.ir/fa"), now)).toEqual({ visitStart: false, source: "instagram", referrerHost: null });
  });

  it("30 minutes idle or a new outside source starts a new visit", () => {
    expect(attributeHit({ occurredAt: ago(VISIT_IDLE_MS + 1), source: "google" }, c("https://clicksp.ir/fa"), now)).toMatchObject({ visitStart: true, source: "direct" });
    expect(attributeHit({ occurredAt: ago(60_000), source: "google" }, c("https://t.me/x"), now)).toMatchObject({ visitStart: true, source: "telegram" });
    expect(attributeHit({ occurredAt: ago(60_000), source: "google" }, c("https://google.com/"), now)).toMatchObject({ visitStart: false });
  });
});

describe("what is counted", () => {
  it("skips bots, scripts and missing user agents", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isBot("curl/8.0")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot("Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")).toBe(false);
  });

  it("counts store pages only", () => {
    expect(isTrackedPath("/fa")).toBe(true);
    expect(isTrackedPath("/fa/p/%D9%84%D9%86%D8%AA")).toBe(true);
    for (const path of ["/fa/admin", "/en/admin/visits", "/admin", "/api/visits", "/_next/static/x", "/logo.png", "//evil.com", "fa", "/fa/\u202Etxt"]) {
      expect(isTrackedPath(path)).toBe(false);
    }
  });
});

describe("isBot: Google's other crawlers and automation", () => {
  it("flags them, not ordinary phones", () => {
    expect(isBot("Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)")).toBe(true);
    expect(isBot("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther)")).toBe(true);
    expect(isBot("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36", true)).toBe(true);
    expect(isBot("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36")).toBe(false);
  });
});
