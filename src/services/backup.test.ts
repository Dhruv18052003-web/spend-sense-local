import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type SpendSenseDb } from "../db/schema";
import {
  BACKUP_APP, BACKUP_VERSION, BackupError, deleteAllData, exportBackup, expensesToCsv, importBackup, MAX_BACKUP_BYTES, parseBackup,
  type Backup,
} from "./backup";
import { createLedger, type Ledger } from "./ledger";
import { createSettings } from "./settings";

let n = 0;
let db: SpendSenseDb;
let ledger: Ledger;
const clock = new Date("2026-12-28T10:00:00Z");

async function fresh() {
  db = createDb(`backup-${++n}-${Math.random()}`);
  ledger = createLedger(db, { now: () => clock });
  await ledger.createProfile({ name: "Dhruv", currency: "INR", timeZone: "Asia/Kolkata", startingBalanceCents: 500000 });
}

async function fill() {
  const a = await ledger.addExpense({ label: "coffee", amountCents: 5000, categoryId: "food_groceries" });
  await ledger.addExpense({ label: 'say "hi", please', amountCents: 12050, categoryId: "pet_care", categoryDescription: "Pets", spentAt: "2026-12-20" });
  await ledger.addIncome({ source: "salary", amountCents: 2500000 });
  await ledger.updateExpense(a.expense.id, { amountCents: 10000 }); // leaves a chat note
}

async function expectBackupError(text: string) {
  expect(() => parseBackup(text)).toThrow(BackupError);
}

const valid = (): Backup => ({
  app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: 1,
  profile: { name: "A", currency: "INR", timeZone: "UTC", startingBalanceCents: 1000, createdAt: 1 },
  categories: [{ id: "food_meals", description: "" }],
  expenses: [{ rawLabel: "lunch", categoryId: "food_meals", amountCents: 500, spentAt: "2026-01-01", createdAt: 1 }],
  income: [], messages: [],
});

beforeEach(fresh);

describe("export and import", () => {
  it("a backup restores exactly the same data on a clean device", async () => {
    await fill();
    const before = {
      balance: await ledger.getBalanceCents(),
      list: (await ledger.listExpenses()).results.map(({ rawLabel, amountCents, categoryId, spentAt }) => ({ rawLabel, amountCents, categoryId, spentAt })),
      messages: (await ledger.listMessages()).map((m) => m.content),
      categories: await ledger.listCategories(),
    };
    const file = JSON.stringify(await exportBackup(db));

    await fresh(); // a different, empty device
    const summary = await importBackup(db, parseBackup(file));

    expect(summary).toMatchObject({ expenses: 2, income: 1, messages: 1 });
    expect(await ledger.getBalanceCents()).toBe(before.balance);
    expect((await ledger.listExpenses()).results.map(({ rawLabel, amountCents, categoryId, spentAt }) => ({ rawLabel, amountCents, categoryId, spentAt }))).toEqual(before.list);
    expect((await ledger.listMessages()).map((m) => m.content)).toEqual(before.messages);
    expect(await ledger.listCategories()).toEqual(before.categories);
    expect((await ledger.checkIntegrity()).ok).toBe(true);
    expect(await ledger.getProfile()).toMatchObject({ name: "Dhruv", currency: "INR", timeZone: "Asia/Kolkata" });
  });

  it("replaces what was on the device and clears any open follow-up question", async () => {
    await fill();
    const file = JSON.stringify(valid());
    await ledger.rememberPending({ kind: "expense", rawLabel: "x", sourceMessage: "x" });
    await importBackup(db, parseBackup(file));
    expect((await ledger.listExpenses()).count).toBe(1);
    expect(await ledger.getActivePending()).toBeUndefined();
    expect(await ledger.getBalanceCents()).toBe(500); // 1000 start - 500 lunch
  });

  it("never contains the API key", async () => {
    await createSettings(db).saveApiKey("sk-test-0123456789abcdefghij");
    await fill();
    expect(JSON.stringify(await exportBackup(db))).not.toContain("sk-test");
  });

  it("keeps the API key and model when importing", async () => {
    const settings = createSettings(db);
    await settings.saveApiKey("sk-test-0123456789abcdefghij");
    await settings.setModel("gpt-6-luna");
    await importBackup(db, parseBackup(JSON.stringify(valid())));
    expect(await settings.getApiKey()).toBe("sk-test-0123456789abcdefghij");
    expect(await settings.getModel()).toBe("gpt-6-luna");
  });

  it("recomputes the wallet, so an edited file cannot create money", async () => {
    const forged = { ...valid(), wallet: { balanceCents: 99_999_999 }, balanceCents: 99_999_999 };
    await importBackup(db, parseBackup(JSON.stringify(forged)));
    expect(await ledger.getBalanceCents()).toBe(500);
  });

  it("exporting before setup says so", async () => {
    db = createDb(`backup-empty-${++n}`);
    await expect(exportBackup(db)).rejects.toBeInstanceOf(BackupError);
  });
});

describe("rejecting bad files", () => {
  it("rejects text that is not JSON, or not ours", async () => {
    for (const text of ["", "not json", "[]", "null", "{}", JSON.stringify({ app: "other", version: 1 }), JSON.stringify({ ...valid(), version: 2 })]) {
      await expectBackupError(text);
    }
  });

  it("rejects damaged or malicious values and names the problem area", async () => {
    // Deliberately loose: these tests build broken files, including wrong types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mutate = (f: (b: any) => void) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = valid();
      f(b);
      return JSON.stringify(b);
    };
    const bad = [
      mutate((b) => (b.expenses[0].amountCents = -5)),
      mutate((b) => (b.expenses[0].amountCents = 1.5)),
      mutate((b) => (b.expenses[0].amountCents = 10_000_000_000)),
      mutate((b) => (b.expenses[0].amountCents = "500")),
      mutate((b) => (b.expenses[0].spentAt = "2026-02-30")),
      mutate((b) => (b.expenses[0].rawLabel = "  ")),
      mutate((b) => (b.expenses[0].categoryId = "Bad Id")),
      mutate((b) => (b.profile.currency = "inr")),
      mutate((b) => (b.profile.timeZone = "Mars/Phobos")),
      mutate((b) => (b.profile.startingBalanceCents = -1)),
      mutate((b) => (b.income = [{ source: "x", amountCents: 0, receivedAt: "2026-01-01", createdAt: 1 }])),
      mutate((b) => (b.messages = [{ role: "system", content: "x", createdAt: 1 }])),
      mutate((b) => delete b.profile),
    ];
    for (const text of bad) await expectBackupError(text);
    try { parseBackup(bad[0]!); } catch (e) { expect((e as Error).message).toContain("expenses.0.amountCents"); }
  });

  it("rejects an expense whose category is not in the file", async () => {
    const b = valid();
    b.expenses[0]!.categoryId = "missing_one";
    expect(() => parseBackup(JSON.stringify(b))).toThrow(/missing_one/);
  });

  it("rejects oversized files before parsing them", async () => {
    expect(() => parseBackup("x".repeat(MAX_BACKUP_BYTES + 1))).toThrow(/too large/);
  });

  it("ignores extra or dangerous keys instead of storing them", async () => {
    const text = JSON.stringify(valid()).replace('{"app"', '{"__proto__":{"polluted":true},"app"');
    const parsed = parseBackup(text);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(parsed)).not.toContain("polluted");
  });

  it("a failed import leaves the existing data untouched", async () => {
    await fill();
    const balance = await ledger.getBalanceCents();
    const bad = valid();
    bad.categories = [{ id: "food_meals", description: "" }, { id: "food_meals", description: "dup" }]; // duplicate key aborts the transaction
    await expect(importBackup(db, bad)).rejects.toThrow();
    expect((await ledger.listExpenses()).count).toBe(2);
    expect(await ledger.getBalanceCents()).toBe(balance);
    expect(await ledger.getProfile()).toMatchObject({ name: "Dhruv" });
  });
});

describe("delete everything", () => {
  it("wipes money data, settings and the key", async () => {
    await fill();
    await createSettings(db).saveApiKey("sk-test-0123456789abcdefghij");
    await deleteAllData(db);
    for (const table of db.tables) expect(await table.count(), table.name).toBe(table.name === "categories" ? 0 : 0);
    expect(await ledger.getProfile()).toBeUndefined();
  });
});

describe("csv", () => {
  it("writes a header, newest first, with quotes escaped", async () => {
    await fill();
    const csv = expensesToCsv(await exportBackup(db));
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toBe("date,item,category,amount,currency");
    expect(lines[1]).toBe("2026-12-28,coffee,food_groceries,100.00,INR");
    expect(lines[2]).toBe('2026-12-20,"say ""hi"", please",pet_care,120.50,INR');
  });

  it("neutralises spreadsheet formulas", async () => {
    const b = valid();
    b.expenses = ["=HYPERLINK(\"http://evil\")", "+1+1", "-2", "@SUM(A1)"].map((rawLabel) => ({ ...b.expenses[0]!, rawLabel }));
    const csv = expensesToCsv(b);
    for (const line of csv.trimEnd().split("\n").slice(1)) expect(line.split(",")[1]?.replace(/^"/, ""), line).toMatch(/^'/);
  });
});
