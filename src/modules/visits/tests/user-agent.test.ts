import { describe, expect, it } from "vitest";
import { parseUserAgent } from "../domain/user-agent";

describe("parseUserAgent", () => {
  it("reads iPhone Safari", () => {
    expect(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Mobile/15E148 Safari/604.1")).toEqual({
      device: "mobile",
      os: "iOS 18.7",
      browser: "Safari 27",
      model: "iPhone",
    });
  });

  it("reads Android Chrome and Samsung Internet, with client hints for the model and real version", () => {
    const chrome = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
    expect(parseUserAgent(chrome)).toEqual({ device: "mobile", os: "Android 10", browser: "Chrome 158", model: null });
    expect(parseUserAgent(chrome, { model: "SM-A546E", platformVersion: "15.0.0" })).toMatchObject({ os: "Android 15", model: "SM-A546E" });
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36").browser).toBe("Samsung Internet 31");
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 13; SM-A515F Build/TP1A.220624.014) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36").model).toBe("SM-A515F");
  });

  it("reads desktop browsers and tablets", () => {
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toEqual({ device: "desktop", os: "Windows 10/11", browser: "Edge 131", model: null });
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/120 Safari/537.36").device).toBe("tablet");
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 12; M2101K6G Build/SKQ1; wv) AppleWebKit/537.36 Version/4.0 Chrome/120 Mobile Safari/537.36 Instagram 300.0").browser).toBe("Instagram");
    expect(parseUserAgent(null)).toEqual({ device: null, os: null, browser: null, model: null });
  });
});
