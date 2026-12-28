import { DomainError } from "./errors";

/** Dates are plain "YYYY-MM-DD" strings in the user's own time zone. */
export type IsoDate = string;

export type TimeRange =
  | { type: "today" | "yesterday" | "this_month" | "last_month" }
  | { type: "last_n_days"; value: number };

export const MAX_LAST_N_DAYS = 366;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string") return false;
  const m = ISO.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The browser's own time zone, e.g. "Europe/Rome". */
export function detectTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidTimeZone(zone) ? zone : "UTC";
}

/** What day it is, right now, in the given time zone. */
export function todayInZone(now: Date, timeZone: string): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function toUtc(date: IsoDate): Date {
  if (!isValidIsoDate(date)) throw new DomainError("invalid_date", `Not a valid date: ${date}`);
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

export function startOfMonth(date: IsoDate): IsoDate {
  return `${date.slice(0, 7)}-01`;
}

/**
 * The AI says "last_month"; the rules here turn that into real dates (never the AI).
 * Returns null for anything missing or unusable, so the caller can say "unsupported"
 * instead of silently searching all time.
 */
export function resolveTimeRange(range: unknown, today: IsoDate): { start: IsoDate; end: IsoDate } | null {
  if (typeof range !== "object" || range === null) return null;
  const r = range as { type?: unknown; value?: unknown };
  switch (r.type) {
    case "today":
      return { start: today, end: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { start: y, end: y };
    }
    case "this_month":
      return { start: startOfMonth(today), end: today };
    case "last_month": {
      const end = addDays(startOfMonth(today), -1);
      return { start: startOfMonth(end), end };
    }
    case "last_n_days": {
      const n = r.value;
      if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_LAST_N_DAYS) {
        return { start: addDays(today, -n), end: today };
      }
      return null;
    }
    default:
      return null;
  }
}
