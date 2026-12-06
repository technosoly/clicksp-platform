import { describe, expect, it } from "vitest";
import { lastDays, periodRanges, tehranDay } from "../domain/periods";

describe("report periods (Tehran time, Jalali calendar)", () => {
  it("uses the Tehran calendar day", () => {
    // 21:00 UTC is 00:30 the next day in Tehran (UTC+3:30).
    expect(tehranDay(new Date("2026-12-06T21:00:00Z"))).toBe("2026-12-07");
    expect(tehranDay(new Date("2026-12-06T20:00:00Z"))).toBe("2026-12-06");
  });

  it("week from Saturday, Jalali month and year", () => {
    // Sunday 6 December 2026 = 15 Azar 1405 (Azar is month 9). 1 Farvardin 1405 = 21 March 2026.
    const r = periodRanges(new Date("2026-12-06T09:00:00Z"));
    expect(r.today).toEqual({ from: "2026-12-06", to: "2026-12-06" });
    expect(r.week).toEqual({ from: "2026-12-05", to: "2026-12-06" });
    expect(r.month).toEqual({ from: "2026-11-22", to: "2026-12-06" });
    expect(r.year).toEqual({ from: "2026-03-21", to: "2026-12-06" });
  });

  it("on the first day of a Jalali year every period starts today or earlier", () => {
    const r = periodRanges(new Date("2026-03-21T09:00:00Z"));
    expect(r.year.from).toBe("2026-03-21");
    expect(r.month.from).toBe("2026-03-21");
  });

  it("last n days, oldest first", () => {
    expect(lastDays(new Date("2026-12-06T09:00:00Z"), 3)).toEqual(["2026-12-04", "2026-12-05", "2026-12-06"]);
  });
});
