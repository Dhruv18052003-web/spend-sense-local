import { describe, expect, it } from "vitest";
import { describeDelete, describeEdit, type ExpenseSnapshot } from "./notes";

const base: ExpenseSnapshot = { rawLabel: "coffee", amountCents: 5000, spentAt: "2026-12-22", categoryId: "food_groceries" };

describe("chat notes", () => {
  it("describes an amount change", () => {
    expect(describeEdit(base, { ...base, amountCents: 10000 }, "INR", 2720000)).toBe(
      'Edited "coffee": amount INR 50.00 → INR 100.00. Balance: INR 27200.00.',
    );
  });

  it("lists every changed field", () => {
    const note = describeEdit(base, { rawLabel: "latte", amountCents: 5000, spentAt: "2026-12-21", categoryId: "food_meals" }, "EUR", 95000);
    expect(note).toContain('item "coffee" → "latte"');
    expect(note).toContain("date 2026-12-22 → 2026-12-21");
    expect(note).toContain("category food_groceries → food_meals");
    expect(note).not.toContain("amount");
  });

  it("returns null when nothing changed", () => {
    expect(describeEdit(base, { ...base }, "INR", 0)).toBeNull();
  });

  it("describes a delete", () => {
    expect(describeDelete("coffee", 5000, "EUR", 105000)).toBe('Deleted "coffee" (EUR 50.00). Balance: EUR 1050.00.');
  });
});
