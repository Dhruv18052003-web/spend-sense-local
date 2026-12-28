import { describe, expect, it } from "vitest";
import { parseBareAmount, parseItemCandidate } from "./parse";

describe("parseBareAmount", () => {
  it("understands a message that is only an amount", () => {
    const good: Record<string, number> = {
      "50": 5000, "50.5": 5050, "1,250": 125000, "₹50": 5000, "Rs 50": 5000, "Rs. 50": 5000, "INR 50": 5000,
      "50 rs": 5000, "50 rupees": 5000, "50/-": 5000, " 75 ": 7500, $12: 1200,
    };
    for (const [text, cents] of Object.entries(good)) expect(parseBareAmount(text), text).toBe(cents);
  });

  it("ignores everything else", () => {
    for (const text of ["coffee 50", "50 coffee", "0", "-5", "", "abc", "50 and 60", "hello"]) {
      expect(parseBareAmount(text), text).toBeNull();
    }
  });
});

describe("parseItemCandidate", () => {
  it("accepts a short item name", () => {
    expect(parseItemCandidate("Coffee")).toBe("coffee");
    expect(parseItemCandidate("auto rickshaw")).toBe("auto rickshaw");
    expect(parseItemCandidate("  Chai  ")).toBe("chai");
  });

  it("rejects numbers, questions, long text and non-answers", () => {
    const bad = ["coffee 50", "how much was it?", "", "a b c d e f", "x".repeat(80), "hi", "Thanks!", "cancel", "nahi", "Never mind"];
    for (const text of bad) expect(parseItemCandidate(text), text).toBeNull();
  });
});
