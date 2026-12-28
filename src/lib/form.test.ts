import { describe, expect, it } from "vitest";
import { currencyOptions, guessCurrency, parseStartingAmount, timeZoneOptions } from "./form";

describe("form helpers", () => {
  it("accepts a starting amount of zero but not blanks or junk", () => {
    expect(parseStartingAmount("0")).toBe(0);
    expect(parseStartingAmount("0.00")).toBe(0);
    expect(parseStartingAmount("5000")).toBe(500000);
    expect(parseStartingAmount("1,250.50")).toBe(125050);
    for (const bad of ["", "  ", "abc", "-5", "1e3"]) expect(parseStartingAmount(bad), bad).toBeNull();
  });

  it("offers currencies and time zones, including the browser's own", () => {
    expect(currencyOptions().length).toBeGreaterThan(3);
    expect(timeZoneOptions()).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("guesses a starting currency", () => {
    expect(guessCurrency("Asia/Kolkata")).toBe("INR");
    expect(guessCurrency("Europe/Rome")).toBe("EUR");
    expect(guessCurrency("Europe/London")).toBe("GBP");
    expect(guessCurrency("America/New_York")).toBe("USD");
  });
});
