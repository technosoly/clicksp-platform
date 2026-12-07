/**
 * What a visitor's browser says about itself (the User-Agent header, plus the
 * optional client hints the store page sends): device type, operating
 * system, browser and, where the phone reports it, its model. Pure logic, no
 * I/O. Approximate by nature: a browser can claim anything.
 */

export type DeviceType = "mobile" | "tablet" | "desktop";

export interface ParsedAgent {
  device: DeviceType | null;
  os: string | null;
  browser: string | null;
  model: string | null;
}

const cut = (value: string | null | undefined, max: number) => {
  const v = value?.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  return v ? v.slice(0, max) : null;
};

const major = (v: string | undefined) => (v ? v.split(/[._]/)[0] : "");

function osOf(ua: string, platformVersion: string | null): string | null {
  let m: RegExpMatchArray | null;
  if ((m = ua.match(/Android[ /]?([\d.]+)?/i))) {
    // Chrome freezes the version at 10 in the header; the client hint has the real one.
    const version = platformVersion ? major(platformVersion) : major(m[1]);
    return `Android${version ? ` ${version}` : ""}`;
  }
  if ((m = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+)[_.](\d+)/))) return `iOS ${m[1]}.${m[2]}`;
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if ((m = ua.match(/Windows NT ([\d.]+)/))) {
    if (m[1] === "10.0") return platformVersion && Number(major(platformVersion)) >= 13 ? "Windows 11" : "Windows 10/11";
    return ({ "6.3": "Windows 8.1", "6.2": "Windows 8", "6.1": "Windows 7" } as Record<string, string>)[m[1]!] ?? "Windows";
  }
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Macintosh|Mac OS X/.test(ua)) return "macOS";
  if (/Linux/.test(ua)) return "Linux";
  return null;
}

/** Order matters: in-app browsers and Chromium-based ones also say "Chrome" and "Safari". */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Instagram/, "Instagram"],
  [/FBAN|FBAV|FB_IAB/, "Facebook"],
  [/Telegram/i, "Telegram"],
  [/WhatsApp/i, "WhatsApp"],
  [/\bGSA\/([\d]+)/, "Google app"],
  [/EdgA?\/(\d+)|Edg\/(\d+)/, "Edge"],
  [/OPR\/(\d+)|Opera/, "Opera"],
  [/SamsungBrowser\/(\d+)/, "Samsung Internet"],
  [/YaBrowser\/(\d+)/, "Yandex"],
  [/MiuiBrowser\/(\d+)/, "Mi Browser"],
  [/UCBrowser\/(\d+)/, "UC Browser"],
  [/Firefox\/(\d+)|FxiOS\/(\d+)/, "Firefox"],
  [/CriOS\/(\d+)/, "Chrome"],
  [/; wv\)/, "WebView"],
  [/Chrome\/(\d+)/, "Chrome"],
  [/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari\//, "Safari"],
];

function browserOf(ua: string): string | null {
  for (const [pattern, name] of BROWSERS) {
    const m = ua.match(pattern);
    if (m) {
      const version = m.slice(1).find(Boolean);
      return version ? `${name} ${version}` : name;
    }
  }
  return null;
}

function deviceOf(ua: string): DeviceType | null {
  if (/iPad|Tablet|PlayBook|Silk/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return "tablet";
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return "mobile";
  if (/Windows NT|Macintosh|X11|CrOS|Linux/.test(ua)) return "desktop";
  return null;
}

function modelOf(ua: string, hint: string | null): string | null {
  if (hint) return cut(hint, 60);
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  // "Linux; Android 13; SM-A515F)" or "... ; SM-A515F Build/..."; Chrome's reduced header says only "K".
  const m = ua.match(/Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i);
  const model = m?.[1]?.trim();
  return model && model !== "K" && !/^(?:wv|Mobile|U)$/i.test(model) ? cut(model, 60) : null;
}

export function parseUserAgent(userAgent: string | null, hints: { model?: string | null; platformVersion?: string | null } = {}): ParsedAgent {
  const ua = userAgent ?? "";
  if (!ua) return { device: null, os: null, browser: null, model: null };
  const platformVersion = hints.platformVersion && /^[\d.]{1,20}$/.test(hints.platformVersion) ? hints.platformVersion : null;
  return { device: deviceOf(ua), os: osOf(ua, platformVersion), browser: browserOf(ua), model: modelOf(ua, cut(hints.model, 60)) };
}
