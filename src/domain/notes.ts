import { centsToString, formatMoney } from "./money";

export interface ExpenseSnapshot {
  rawLabel: string;
  amountCents: number;
  spentAt: string;
  categoryId: string;
}

/** Plain-text line added to the chat after an edit. Returns null when nothing changed. */
export function describeEdit(before: ExpenseSnapshot, after: ExpenseSnapshot, currency: string, balanceCents: number): string | null {
  const parts: string[] = [];
  if (before.rawLabel !== after.rawLabel) parts.push(`item "${before.rawLabel}" → "${after.rawLabel}"`);
  if (before.amountCents !== after.amountCents)
    parts.push(`amount ${formatMoney(before.amountCents, currency)} → ${formatMoney(after.amountCents, currency)}`);
  if (before.spentAt !== after.spentAt) parts.push(`date ${before.spentAt} → ${after.spentAt}`);
  if (before.categoryId !== after.categoryId) parts.push(`category ${before.categoryId} → ${after.categoryId}`);
  if (parts.length === 0) return null;
  return `Edited "${after.rawLabel}": ${parts.join(", ")}. Balance: ${currency} ${centsToString(balanceCents)}.`;
}

export function describeDelete(label: string, amountCents: number, currency: string, balanceCents: number): string {
  return `Deleted "${label}" (${formatMoney(amountCents, currency)}). Balance: ${currency} ${centsToString(balanceCents)}.`;
}
