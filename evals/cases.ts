import type { EvalCase } from "./types";

export const SMOKE: EvalCase[] = [
  { id: "s1", group: "english", message: "Chips 50", expect: { intent: "log_expense", item: ["chips"], amount: 50, missing: [], reply: false } },
  { id: "s2", group: "hinglish", message: "kal auto 120", expect: { intent: "log_expense", amount: 120, date: "2026-12-27", missing: [] } },
  { id: "s3", group: "query", message: "Last month food ka kharcha?", expect: { intent: "query", query: { type: "aggregate", range: { type: "last_month" }, ids: ["food_packaged_snacks", "food_meals", "food_groceries", "food_dairy"] } } },
  { id: "s4", group: "balance", message: "mera balance kitna hai?", expect: { intent: "query", query: { type: "balance", range: null } } },
  { id: "s5", group: "incomplete", message: "Bought coffee", expect: { intent: "log_expense", amount: null, missing: ["amount"], reply: true } },
];
