export const MISC_ID = "miscellaneous";
export const CATEGORY_ID_RE = /^[a-z][a-z0-9_]{1,99}$/;

export interface CategorySeed {
  id: string;
  description: string;
}

/** The categories every new install starts with (same as the original app) plus a catch-all. */
export const SEED_CATEGORIES: readonly CategorySeed[] = [
  { id: "food_packaged_snacks", description: "Packaged snack foods like chips, wafers, namkeen" },
  { id: "food_meals", description: "Cooked meals such as lunch, dinner, tiffin" },
  { id: "food_groceries", description: "Household grocery items like rice, wheat, pulses" },
  { id: "food_dairy", description: "Milk and dairy products" },
  { id: "transport_auto", description: "Local transport such as auto-rickshaw" },
  { id: "transport_bus", description: "Bus travel expenses" },
  { id: "transport_taxi", description: "Taxi or cab services like Uber, Ola" },
  { id: "utilities_electricity", description: "Electricity bill payments" },
  { id: "utilities_gas", description: "Cooking gas or LPG cylinder" },
  { id: "utilities_water", description: "Water-related bills" },
  { id: "health_medicine", description: "Medicines and basic healthcare expenses" },
  { id: "education_fees", description: "School or college fees" },
  { id: MISC_ID, description: "Expenses that do not fit any other category" },
];

export function isValidCategoryId(id: unknown): id is string {
  return typeof id === "string" && CATEGORY_ID_RE.test(id);
}

/** "Pet Care!" -> "pet_care". The result may still be invalid (too short, starts with a digit): check isValidCategoryId. */
export function tidyCategoryId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Which categories does a phrase name, judged by words alone (no AI)?
 * Category ids are group_item, so "food" matches every food_* id and "packaged snacks" matches food_packaged_snacks.
 * Whole words only: "bus" matches transport_bus but not business_travel. An empty or unmatched phrase matches nothing.
 */
export function fallbackCategoryIds(phrase: string, allIds: readonly string[]): string[] {
  const words = phrase
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  return allIds.filter((id) => {
    const parts = id.split("_");
    return words.every((w) => parts.includes(w));
  });
}
