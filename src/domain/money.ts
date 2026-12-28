/**
 * Money is stored as whole cents (integers) so adding and subtracting never drifts.
 * Largest allowed amount: 99,999,999.99 (the old backend allowed 10 digits).
 */
export const MAX_CENTS = 9_999_999_999;

/**
 * "50", "1,250.5", 50, 12.345 -> cents, or null if it is not a positive amount of at least 0.01.
 * Rounds to the nearest cent. Rejects zero, negatives, NaN, Infinity, text and absurdly large values.
 */
export function parseAmountToCents(value: unknown): number | null {
  let n: number;
  if (typeof value === "number") {
    n = value;
  } else if (typeof value === "string") {
    const cleaned = value.trim().replace(/,/g, "");
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
    n = Number(cleaned);
  } else {
    return null;
  }
  if (!Number.isFinite(n) || n <= 0) return null;
  const cents = Math.round(Number(n.toFixed(2)) * 100);
  return cents >= 1 && cents <= MAX_CENTS ? cents : null;
}

/** 5000 -> "50.00", -250 -> "-2.50" */
export function centsToString(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** 5000, "INR" -> "INR 50.00" */
export function formatMoney(cents: number, currency: string): string {
  return `${currency} ${centsToString(cents)}`;
}
