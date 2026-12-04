import { describe, expect, it } from "vitest";
import { toNationalMobileDigits } from "../domain/phone";
import { webOtpLine, withWebOtpLine } from "../domain/web-otp";

describe("webOtpLine", () => {
  it("names the site's host and the code", () => {
    expect(webOtpLine("https://clicksp.ir", "123456")).toBe("@clicksp.ir #123456");
    expect(webOtpLine("https://www.Clicksp.ir/fa", "123456")).toBe("@www.clicksp.ir #123456");
    expect(webOtpLine("http://localhost:3000", "123456")).toBe("@localhost #123456");
  });

  it("gives no line for a broken URL or code", () => {
    expect(webOtpLine("not a url", "123456")).toBeNull();
    expect(webOtpLine("https://clicksp.ir", "12ab")).toBeNull();
  });
});

describe("withWebOtpLine", () => {
  it("puts the line last, after a blank line", () => {
    const text = withWebOtpLine("کد ورود: 123456\nاین کد را به کسی ندهید.\n", "https://clicksp.ir", "123456");
    expect(text).toBe("کد ورود: 123456\nاین کد را به کسی ندهید.\n\n@clicksp.ir #123456");
    expect(text.split("\n").at(-1)).toBe("@clicksp.ir #123456");
  });

  it("leaves the text alone when APP_URL is unusable", () => {
    expect(withWebOtpLine("کد: 123456", "nope", "123456")).toBe("کد: 123456");
  });
});

describe("toNationalMobileDigits", () => {
  it.each([
    ["09121234567", "09121234567"],
    ["+98 912 123 4567", "09121234567"],
    ["00989121234567", "09121234567"],
    ["9121234567", "09121234567"],
    ["۰۹۱۲۱۲۳۴۵۶۷", "09121234567"],
    ["٠٩١٢١٢٣٤٥٦٧", "09121234567"],
    ["0912 12", "091212"],
    ["abc", ""],
  ])("%s → %s", (input, expected) => {
    expect(toNationalMobileDigits(input)).toBe(expected);
  });
});
