/**
 * Report periods on the store's calendar: Tehran time, Jalali weeks (from
 * Saturday), months and years. Days are ISO dates (YYYY-MM-DD) of the Tehran
 * calendar day, which is how visit_daily_stats stores them. Pure logic.
 */

export type PeriodKey = "today" | "week" | "month" | "year";
export const PERIODS: readonly PeriodKey[] = ["today", "week", "month", "year"];

export interface DayRange {
  from: string;
  to: string;
}

const TZ = "Asia/Tehran";

function parts(date: Date, calendar: "gregory" | "persian"): Record<string, string> {
  const fmt = new Intl.DateTimeFormat(`en-US-u-ca-${calendar}-nu-latn`, { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", weekday: "short" });
  return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
}

/** The Tehran calendar day of an instant, as YYYY-MM-DD. */
export function tehranDay(date: Date): string {
  const p = parts(date, "gregory");
  return `${p.year}-${p.month!.padStart(2, "0")}-${p.day!.padStart(2, "0")}`;
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const WEEK_OFFSET: Record<string, number> = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 };

/** Today, this week (from Saturday), this Jalali month and this Jalali year, each up to today. */
export function periodRanges(now: Date): Record<PeriodKey, DayRange> {
  const today = tehranDay(now);
  const g = parts(now, "gregory");
  const j = parts(now, "persian");
  const jMonth = Number(j.month);
  const jDay = Number(j.day);
  // Jalali months 1-6 have 31 days, 7-11 have 30.
  const dayOfYear = (jMonth <= 6 ? (jMonth - 1) * 31 : 186 + (jMonth - 7) * 30) + jDay;
  return {
    today: { from: today, to: today },
    week: { from: addDays(today, -(WEEK_OFFSET[g.weekday!] ?? 0)), to: today },
    month: { from: addDays(today, -(jDay - 1)), to: today },
    year: { from: addDays(today, -(dayOfYear - 1)), to: today },
  };
}

/** The last n days up to today, oldest first. */
export function lastDays(now: Date, n: number): string[] {
  const today = tehranDay(now);
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}
