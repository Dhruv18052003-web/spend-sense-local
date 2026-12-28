import { parseAmountToCents } from "../domain/money";
import { isValidTimeZone, detectTimeZone } from "../domain/dates";

/** "Amount to track": zero is allowed (you can start from nothing), blanks and junk are not. Returns cents or null. */
export function parseStartingAmount(text: string): number | null {
  const t = text.trim().replace(/,/g, "");
  if (/^0+(\.0+)?$/.test(t)) return 0;
  return parseAmountToCents(t);
}

export function currencyOptions(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency");
    if (list?.length) return list;
  } catch {
    /* fall through */
  }
  return ["INR", "USD", "EUR", "GBP", "AUD", "CAD", "JPY"];
}

export function timeZoneOptions(): string[] {
  const detected = detectTimeZone();
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    /* fall through */
  }
  const all = list.filter(isValidTimeZone);
  if (!all.includes(detected)) all.unshift(detected);
  return all;
}

/** A sensible starting currency from the user's time zone. They can change it. */
export function guessCurrency(timeZone: string): string {
  if (timeZone === "Asia/Kolkata" || timeZone === "Asia/Calcutta") return "INR";
  if (timeZone === "Europe/London") return "GBP";
  if (timeZone.startsWith("Europe/")) return "EUR";
  return "USD";
}
