import { describe, expect, it } from "vitest";
import { centsToString, formatMoney, MAX_CENTS, parseAmountToCents } from "./money";

describe("parseAmountToCents", () => {
  it("accepts normal amounts", () => {
    expect(parseAmountToCents(50)).toBe(5000);
    expect(parseAmountToCents("12.5")).toBe(1250);
    expect(parseAmountToCents("1,250")).toBe(125000);
    expect(parseAmountToCents(0.1 + 0.2)).toBe(30); // no floating-point drift
    expect(parseAmountToCents(0.01)).toBe(1);
  });

  it("rejects zero, negatives, non-numbers and tiny values", () => {
    for (const bad of [0, -5, "abc", "", "nan", "inf", NaN, Infinity, true, null, undefined, "0.001", {}, [], "5-3", "1e3"]) {
      expect(parseAmountToCents(bad), String(bad)).toBeNull();
    }
  });

  it("enforces the largest amount", () => {
    expect(parseAmountToCents(99_999_999.99)).toBe(MAX_CENTS);
    expect(parseAmountToCents(100_000_000)).toBeNull();
  });
});

describe("formatting", () => {
  it("formats cents", () => {
    expect(centsToString(5000)).toBe("50.00");
    expect(centsToString(5)).toBe("0.05");
    expect(centsToString(-250)).toBe("-2.50");
    expect(centsToString(2725000)).toBe("27250.00");
    expect(formatMoney(12345, "INR")).toBe("INR 123.45");
  });
});
