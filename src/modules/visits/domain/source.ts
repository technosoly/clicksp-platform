/**
 * Where a store visit came from: the referring site (or a utm_source tag on
 * the landing link) mapped to a short source key. Pure logic, no I/O.
 */

/** Named sources the report shows on their own; anything else is "other" (with its site name). */
export const NAMED_SOURCES = [
  "google",
  "gmail",
  "bing",
  "yandex",
  "duckduckgo",
  "instagram",
  "telegram",
  "whatsapp",
  "facebook",
  "x",
  "youtube",
  "linkedin",
  "aparat",
  "eitaa",
  "rubika",
  "bale",
  "torob",
  "emalls",
] as const;

export type NamedSource = (typeof NAMED_SOURCES)[number];
export type VisitSource = NamedSource | "direct" | "other";
export const VISIT_SOURCES: readonly VisitSource[] = [...NAMED_SOURCES, "direct", "other"];

export function isVisitSource(value: string): value is VisitSource {
  return (VISIT_SOURCES as readonly string[]).includes(value);
}

/** Site domains (the domain itself or any subdomain of it) per source. */
const DOMAINS: Record<NamedSource, readonly string[]> = {
  google: [],
  gmail: ["mail.google.com"],
  bing: ["bing.com"],
  yandex: [],
  duckduckgo: ["duckduckgo.com"],
  instagram: ["instagram.com"],
  telegram: ["t.me", "telegram.me", "telegram.org"],
  whatsapp: ["whatsapp.com", "wa.me"],
  facebook: ["facebook.com", "fb.com", "fb.me"],
  x: ["twitter.com", "x.com", "t.co"],
  youtube: ["youtube.com", "youtu.be"],
  linkedin: ["linkedin.com", "lnkd.in"],
  aparat: ["aparat.com"],
  eitaa: ["eitaa.com", "eitaa.ir"],
  rubika: ["rubika.ir"],
  bale: ["ble.ir", "bale.ai"],
  torob: ["torob.com", "torob.ir"],
  emalls: ["emalls.ir"],
};

/**
 * Android apps that open links with an android-app:// referrer, by package
 * prefix. Only the Google app (search, Discover, Lens) counts as Google;
 * Gmail is its own source, and other Google apps (Messages, Chrome, Docs ...)
 * are "other" with the app's package name.
 */
const APPS: readonly (readonly [string, NamedSource])[] = [
  ["com.google.android.googlequicksearchbox", "google"],
  ["com.google.android.gm", "gmail"],
  ["com.instagram.", "instagram"],
  ["org.telegram.", "telegram"],
  ["org.thunderdog.challegram", "telegram"],
  ["com.whatsapp", "whatsapp"],
  ["com.facebook.", "facebook"],
  ["com.twitter.", "x"],
  ["com.linkedin.", "linkedin"],
  ["ir.eitaa.", "eitaa"],
  ["app.rbmain.", "rubika"],
  ["ir.nasim", "bale"],
];

/** utm_source values people commonly tag links with. */
const UTM_ALIASES: Record<string, NamedSource> = { ig: "instagram", insta: "instagram", tg: "telegram", fb: "facebook", twitter: "x", wa: "whatsapp", yt: "youtube" };

const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** The source of a site name (lowercase, without "www."), or null when it is not a named one. */
export function sourceOfHost(host: string): NamedSource | null {
  if (within(host, "mail.google.com")) return "gmail";
  // Search engines with many country domains: google.com, google.co.uk, news.google.com ...
  if (/(^|\.)google(\.[a-z]{2,3}){1,2}$/.test(host)) return "google";
  if (/(^|\.)yandex(\.[a-z]{2,3}){1,2}$/.test(host)) return "yandex";
  for (const source of NAMED_SOURCES) {
    if (DOMAINS[source].some((d) => within(host, d))) return source;
  }
  return null;
}

export interface ClassifiedSource {
  /** "internal" means a page of this site (the visit goes on). */
  source: VisitSource | "internal";
  /** The referring site (or app package), for "other" and named sources; null for direct and internal. */
  host: string | null;
}

const cleanHost = (host: string) => host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");

/**
 * Classifies a page view by its referrer and the landing link's utm_source.
 * ownHosts are this site's host names: a referrer from them is internal.
 */
export function classifySource(input: { referrer: string | null; utmSource?: string | null; ownHosts: readonly string[] }): ClassifiedSource {
  const own = input.ownHosts.map(cleanHost);
  const utm = input.utmSource?.trim().toLowerCase().slice(0, 60) ?? "";
  if (/^[a-z0-9._-]{2,60}$/.test(utm)) {
    const named = UTM_ALIASES[utm] ?? (isVisitSource(utm) && utm !== "direct" && utm !== "other" ? utm : null) ?? sourceOfHost(utm);
    if (named) return { source: named, host: null };
    if (!own.includes(utm)) return { source: "other", host: utm };
  }

  const raw = input.referrer?.trim() ?? "";
  if (!raw) return { source: "direct", host: null };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { source: "direct", host: null };
  }
  if (url.protocol === "android-app:") {
    const pkg = url.hostname.toLowerCase();
    // "com.instagram." covers every package under it; "com.google.android.gm" is that app (and its sub-packages) only.
    const app = APPS.find(([prefix]) => (prefix.endsWith(".") ? pkg.startsWith(prefix) : pkg === prefix || pkg.startsWith(`${prefix}.`)));
    return { source: app ? app[1] : "other", host: pkg.slice(0, 255) || null };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { source: "direct", host: null };
  const host = cleanHost(url.hostname);
  if (!host) return { source: "direct", host: null };
  if (own.includes(host)) return { source: "internal", host: null };
  return { source: sourceOfHost(host) ?? "other", host: host.slice(0, 255) };
}

/**
 * Crawlers, link previews, monitoring and scripts. Most never run the page's
 * script that reports a visit; this catches the ones that do.
 */
const BOT = /bot|crawl|spider|slurp|scrape|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|facebookexternalhit|embedly|python|curl|wget|httpclient|axios|node-fetch|go-http|okhttp|java\/|phantomjs|selenium|puppeteer|playwright|google-|-google|googleother|google web preview|google favicon|feedfetcher|mediapartners|bingpreview|petalsearch|bytespider|ahrefs|semrush|mj12|dataprovider|zgrab|masscan|nmap|censys|httpx|scanner/i;

/**
 * Whether a page view looks automated: a crawler, preview or monitoring
 * user agent, or a browser driven by automation (navigator.webdriver).
 */
export function isBot(userAgent: string | null, webdriver = false): boolean {
  return webdriver || !userAgent || userAgent.length < 10 || BOT.test(userAgent);
}

/** Paths that are not store pages: the admin panel, API, files. */
export function isTrackedPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 300) return false;
  // Control and bidi characters could make a log entry look like something else.
  if (/[\p{Cc}\p{Cf}]/u.test(path)) return false;
  return !/^\/(?:(?:fa|en)\/)?(?:admin|api|_next)(?:\/|$)/.test(path) && !/\.[a-z0-9]{2,5}$/i.test(path);
}

/** A visit ends after this much idle time; the next page view starts a new one. */
export const VISIT_IDLE_MS = 30 * 60_000;

/**
 * Whether this page view starts a new visit, and the source it counts under.
 * A page view inside a visit keeps the visit's source; arriving again from
 * another outside source starts a new visit.
 */
export function attributeHit(
  last: { occurredAt: Date; source: string } | null,
  classified: ClassifiedSource,
  now: Date,
): { visitStart: boolean; source: VisitSource; referrerHost: string | null } {
  const lastSource = last && isVisitSource(last.source) ? last.source : "direct";
  const idle = !last || now.getTime() - last.occurredAt.getTime() > VISIT_IDLE_MS;
  const external = classified.source !== "internal" && classified.source !== "direct";
  if (idle || (external && classified.source !== lastSource)) {
    return { visitStart: true, source: classified.source === "internal" ? "direct" : classified.source, referrerHost: classified.host };
  }
  return { visitStart: false, source: lastSource, referrerHost: null };
}
