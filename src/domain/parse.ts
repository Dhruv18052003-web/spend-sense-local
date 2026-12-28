import { parseAmountToCents } from "./money";

// 50 | 50.5 | 1,250 | Rs 50 | Rs. 50 | INR 50 | 50 rs | 50 rupees | ₹50 | 50/-
const BARE_AMOUNT = /^(?:rs\.?|inr|₹|\$|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|rs\.?|inr|rupees?|rupaye|₹)?$/i;

/** A message that is only an amount ("50", "₹50", "1,250") -> cents, else null. */
export function parseBareAmount(text: string): number | null {
  const match = BARE_AMOUNT.exec((text ?? "").trim());
  return match?.[1] ? parseAmountToCents(match[1]) : null;
}

/** Short replies that are clearly not the name of something bought. */
export const NOT_AN_ITEM: ReadonlySet<string> = new Set([
  "hi", "hii", "hello", "hey", "namaste", "ram ram", "thanks", "thank you", "thx", "thankyou",
  "dhanyavad", "shukriya", "ok", "okay", "k", "cancel", "stop", "no", "nope", "nahi", "nahin",
  "never mind", "nevermind", "rehne do", "yes", "haan", "ha", "help",
]);

const MAX_ITEM_WORDS = 5;
const MAX_ITEM_CHARS = 60;

/**
 * A short, number-free phrase that could be the answer to "What did you spend it on?" ("Coffee"),
 * lower-cased, or null. Only used right after the app asked that question.
 */
export function parseItemCandidate(text: string): string | null {
  const t = (text ?? "").trim();
  if (!t || t.length > MAX_ITEM_CHARS || t.includes("?")) return null;
  if (/\d/.test(t) || t.split(/\s+/).length > MAX_ITEM_WORDS) return null;
  const lower = t.toLowerCase();
  return NOT_AN_ITEM.has(lower.replace(/^[ .!]+|[ .!]+$/g, "")) ? null : lower;
}
