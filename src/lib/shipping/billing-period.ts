import type { BillingLevel } from "./types";

const TZ = "America/Los_Angeles";
type AccountLevel = Exclude<BillingLevel, "prepaid">;

/** Calendar date in California, where statements close. */
export function pacificYmd(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function weekdayIndex(now: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(now);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

export function addCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** First day of the open statement. Weekly and bi-weekly start on Monday. */
export function periodStart(level: AccountLevel, now = new Date()): string {
  const ymd = pacificYmd(now);
  if (level === "monthly") return `${ymd.slice(0, 8)}01`;
  const dow = weekdayIndex(now);
  const monday = addCalendarDays(ymd, dow === 0 ? -6 : 1 - dow);
  if (level === "weekly") return monday;
  const anchor = Date.UTC(2024, 0, 1);
  const start = new Date(`${monday}T00:00:00.000Z`).getTime();
  const days = Math.round((start - anchor) / 86_400_000);
  const offset = ((days % 14) + 14) % 14;
  return addCalendarDays(monday, -offset);
}

/** First calendar day after the period. The statement is due at California midnight that day. */
export function periodDueDate(level: AccountLevel, start: string): string {
  if (level === "monthly") {
    const [y, m] = start.split("-").map(Number);
    return new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
  }
  return addCalendarDays(start, level === "biweekly" ? 14 : 7);
}

/** UTC instant of midnight in California on a calendar date. */
export function pacificMidnightIso(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const offsetAt = (utcMs: number) => {
    const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
    const hour = Number(parts.hour) % 24;
    const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second));
    return asUtc - utcMs;
  };
  const noon = Date.UTC(y!, (m ?? 1) - 1, d, 12);
  const first = Date.UTC(y!, (m ?? 1) - 1, d) - offsetAt(noon);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d) - offsetAt(first)).toISOString();
}

export function periodDueIso(level: AccountLevel, start: string): string {
  return pacificMidnightIso(periodDueDate(level, start));
}
