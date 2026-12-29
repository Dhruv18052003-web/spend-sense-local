import { describe, expect, it } from "vitest";
import { fallbackCategoryIds, isValidCategoryId, MISC_ID, SEED_CATEGORIES, tidyCategoryId } from "./categories";

describe("categories", () => {
  it("starts with the original 12 plus the catch-all", () => {
    expect(SEED_CATEGORIES).toHaveLength(13);
    expect(SEED_CATEGORIES.map((c) => c.id)).toContain(MISC_ID);
    expect(new Set(SEED_CATEGORIES.map((c) => c.id)).size).toBe(13);
    for (const c of SEED_CATEGORIES) expect(isValidCategoryId(c.id), c.id).toBe(true);
  });

  it("accepts only lowercase snake_case ids", () => {
    for (const ok of ["food", "pet_care", "a1", "x".repeat(100)]) expect(isValidCategoryId(ok), ok).toBe(true);
    for (const bad of ["Pet Care", "", "a", "1abc", "_x", "x".repeat(101), "food-meals", null, 5]) {
      expect(isValidCategoryId(bad), String(bad)).toBe(false);
    }
  });

  it("matches a broad word to every related category, without AI", () => {
    const ids = SEED_CATEGORIES.map((c) => c.id);
    expect(fallbackCategoryIds("food", ids)).toEqual(["food_packaged_snacks", "food_meals", "food_groceries", "food_dairy"]);
    expect(fallbackCategoryIds("Taxi", ids)).toEqual(["transport_taxi"]);
    expect(fallbackCategoryIds("packaged snacks", ids)).toEqual(["food_packaged_snacks"]);
    expect(fallbackCategoryIds("pets", ids)).toEqual([]);
    expect(fallbackCategoryIds("", ids)).toEqual([]);
    expect(fallbackCategoryIds("!!!", ids)).toEqual([]);
  });

  it("matches whole words, so unrelated ids are not swept in", () => {
    const ids = ["transport_bus", "business_travel", "food_beverages", "food_meals"];
    expect(fallbackCategoryIds("bus", ids)).toEqual(["transport_bus"]);
    expect(fallbackCategoryIds("food", ids)).toEqual(["food_beverages", "food_meals"]);
    expect(fallbackCategoryIds("beverages", ids)).toEqual(["food_beverages"]);
    expect(fallbackCategoryIds("food meal", ids)).toEqual([]); // "meal" is not the word "meals"
  });

  it("tidies a typed name into an id", () => {
    expect(tidyCategoryId("Pet Care!")).toBe("pet_care");
    expect(tidyCategoryId("  food-beverages ")).toBe("food_beverages");
    expect(tidyCategoryId("../../etc")).toBe("etc");
    expect(tidyCategoryId("!!!")).toBe("");
    expect(isValidCategoryId(tidyCategoryId("1 bad"))).toBe(false);
  });
});
