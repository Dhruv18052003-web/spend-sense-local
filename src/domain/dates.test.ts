import { describe, expect, it } from "vitest";
import { addDays, isValidIsoDate, isValidTimeZone, resolveTimeRange, startOfMonth, todayInZone } from "./dates";

describe("dates", () => {
  it("validates real calendar dates only", () => {
    expect(isValidIsoDate("2026-12-28")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true); // leap year
    for (const bad of ["2025-02-29", "2026-13-01", "2026-00-10", "14-06", "2026-1-5", "", null, 5]) {
      expect(isValidIsoDate(bad), String(bad)).toBe(false);
    }
  });

  it("validates time zones", () => {
    expect(isValidTimeZone("Europe/Rome")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    for (const bad of ["Mars/Phobos", "", "   ", null, 5]) expect(isValidTimeZone(bad), String(bad)).toBe(false);
  });

  it("works out 'today' in each user's own time zone", () => {
    const instant = new Date("2025-06-14T20:00:00Z");
    expect(todayInZone(instant, "Pacific/Kiritimati")).toBe("2025-06-15"); // UTC+14
    expect(todayInZone(instant, "America/Los_Angeles")).toBe("2025-06-14");
    expect(todayInZone(instant, "Asia/Kolkata")).toBe("2025-06-15"); // 01:30 next day
    expect(todayInZone(instant, "UTC")).toBe("2025-06-14");
  });

  it("adds days across month, year and leap boundaries", () => {
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2025-03-01", -1)).toBe("2025-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(startOfMonth("2026-12-28")).toBe("2026-12-01");
  });
});

describe("resolveTimeRange", () => {
  const today = "2026-03-15";

  it("resolves the named ranges", () => {
    expect(resolveTimeRange({ type: "today" }, today)).toEqual({ start: today, end: today });
    expect(resolveTimeRange({ type: "yesterday" }, today)).toEqual({ start: "2026-03-14", end: "2026-03-14" });
    expect(resolveTimeRange({ type: "this_month" }, today)).toEqual({ start: "2026-03-01", end: today });
    expect(resolveTimeRange({ type: "last_month" }, today)).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(resolveTimeRange({ type: "last_n_days", value: 7 }, today)).toEqual({ start: "2026-03-08", end: today });
  });

  it("handles year boundaries and leap years", () => {
    expect(resolveTimeRange({ type: "last_month" }, "2026-01-10")).toEqual({ start: "2025-12-01", end: "2025-12-31" });
    expect(resolveTimeRange({ type: "last_month" }, "2024-03-05")).toEqual({ start: "2024-02-01", end: "2024-02-29" });
    expect(resolveTimeRange({ type: "yesterday" }, "2026-01-01")).toEqual({ start: "2025-12-31", end: "2025-12-31" });
  });

  it("refuses anything unusable instead of searching all time", () => {
    const bad: unknown[] = [
      null, undefined, "today", {}, { type: "tomorrow" },
      { type: "last_n_days" }, { type: "last_n_days", value: 0 }, { type: "last_n_days", value: -3 },
      { type: "last_n_days", value: "7" }, { type: "last_n_days", value: 2.5 }, { type: "last_n_days", value: 367 },
      { type: "last_n_days", value: null }, { type: "last_n_days", value: true },
    ];
    for (const range of bad) expect(resolveTimeRange(range, today), JSON.stringify(range)).toBeNull();
  });

  it("allows the largest range", () => {
    expect(resolveTimeRange({ type: "last_n_days", value: 366 }, today)).not.toBeNull();
  });
});
