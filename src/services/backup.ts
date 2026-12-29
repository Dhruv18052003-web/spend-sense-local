import "../lib/zodSetup";
import { z } from "zod";
import type { SpendSenseDb } from "../db/schema";
import { CATEGORY_ID_RE } from "../domain/categories";
import { isValidIsoDate, isValidTimeZone } from "../domain/dates";
import { centsToString, MAX_CENTS } from "../domain/money";

/**
 * Backup file: everything about the user's money, never the API key.
 * The wallet is not stored. It is recomputed on import, so a damaged or edited file cannot create money.
 */
export const BACKUP_APP = "spend-sense-local";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 200_000;

const cents = z.number().int().min(1).max(MAX_CENTS);
const isoDate = z.string().refine(isValidIsoDate, "not a real date");
const timestamp = z.number().int().min(0);

export const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(BACKUP_VERSION),
  exportedAt: timestamp,
  profile: z.object({
    name: z.string().trim().min(1).max(150),
    currency: z.string().regex(/^[A-Z]{3,5}$/),
    timeZone: z.string().refine(isValidTimeZone, "unknown time zone"),
    startingBalanceCents: z.number().int().min(0).max(MAX_CENTS),
    createdAt: timestamp,
  }),
  categories: z.array(z.object({ id: z.string().regex(CATEGORY_ID_RE), description: z.string().max(500) })).max(MAX_ROWS),
  expenses: z
    .array(
      z.object({
        rawLabel: z.string().trim().min(1).max(255),
        categoryId: z.string().regex(CATEGORY_ID_RE),
        amountCents: cents,
        spentAt: isoDate,
        createdAt: timestamp,
      }),
    )
    .max(MAX_ROWS),
  income: z
    .array(z.object({ source: z.string().trim().min(1).max(255), amountCents: cents, receivedAt: isoDate, createdAt: timestamp }))
    .max(MAX_ROWS),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000), createdAt: timestamp }))
    .max(MAX_ROWS),
});
export type Backup = z.infer<typeof backupSchema>;

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

export async function exportBackup(db: SpendSenseDb, now: Date = new Date()): Promise<Backup> {
  const profile = await db.profile.get(1);
  if (!profile) throw new BackupError("There is nothing to back up yet.");
  const [categories, expenses, income, messages] = await Promise.all([
    db.categories.orderBy("id").toArray(),
    db.expenses.orderBy("id").toArray(),
    db.income.orderBy("id").toArray(),
    db.messages.orderBy("id").toArray(),
  ]);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.getTime(),
    profile: {
      name: profile.name,
      currency: profile.currency,
      timeZone: profile.timeZone,
      startingBalanceCents: profile.startingBalanceCents,
      createdAt: profile.createdAt,
    },
    categories: categories.map(({ id, description }) => ({ id, description })),
    expenses: expenses.map(({ rawLabel, categoryId, amountCents, spentAt, createdAt }) => ({ rawLabel, categoryId, amountCents, spentAt, createdAt })),
    income: income.map(({ source, amountCents, receivedAt, createdAt }) => ({ source, amountCents, receivedAt, createdAt })),
    messages: messages.map(({ role, content, createdAt }) => ({ role, content, createdAt })),
  };
}

/** Reads and checks a backup file's text. Throws a BackupError with a plain-language reason. */
export function parseBackup(text: string): Backup {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError("That file is too large to be a backup from this app.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupError("That file is not a valid backup (it is not readable JSON).");
  }
  const result = backupSchema.safeParse(json);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first?.path.join(".") || "file";
    throw new BackupError(`That file is not a valid Spend Sense backup (problem at "${where}").`);
  }
  const backup = result.data;
  const known = new Set(backup.categories.map((c) => c.id));
  const unknown = backup.expenses.find((e) => !known.has(e.categoryId));
  if (unknown) throw new BackupError(`An expense uses the category "${unknown.categoryId}", which is not in the file.`);
  return backup;
}

export interface ImportSummary {
  expenses: number;
  income: number;
  messages: number;
  balanceCents: number;
}

/** Replaces ALL money data on this device with the backup (settings and the API key are kept). One transaction. */
export async function importBackup(db: SpendSenseDb, backup: Backup): Promise<ImportSummary> {
  const balanceCents =
    backup.profile.startingBalanceCents +
    backup.income.reduce((sum, i) => sum + i.amountCents, 0) -
    backup.expenses.reduce((sum, e) => sum + e.amountCents, 0);

  await db.transaction("rw", [db.profile, db.wallet, db.categories, db.expenses, db.income, db.messages, db.pending], async () => {
    await Promise.all([db.profile, db.wallet, db.categories, db.expenses, db.income, db.messages, db.pending].map((t) => t.clear()));
    await db.profile.add({ id: 1, ...backup.profile });
    await db.wallet.put({ id: 1, balanceCents });
    await db.categories.bulkAdd(backup.categories);
    // Insert in the original order so ids keep the same ordering.
    await db.expenses.bulkAdd(backup.expenses as never);
    await db.income.bulkAdd(backup.income as never);
    await db.messages.bulkAdd(backup.messages as never);
  });
  return { expenses: backup.expenses.length, income: backup.income.length, messages: backup.messages.length, balanceCents };
}

/** Wipes every table including settings and the API key. */
export async function deleteAllData(db: SpendSenseDb): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}

/** A spreadsheet-friendly list of expenses. Cells that start like a formula are neutralised. */
export function expensesToCsv(backup: Pick<Backup, "profile" | "expenses">): string {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [["date", "item", "category", "amount", "currency"]];
  const sorted = [...backup.expenses].sort((a, b) => (a.spentAt < b.spentAt ? 1 : a.spentAt > b.spentAt ? -1 : 0));
  for (const e of sorted) {
    rows.push([e.spentAt, e.rawLabel, e.categoryId, centsToString(e.amountCents), backup.profile.currency]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
