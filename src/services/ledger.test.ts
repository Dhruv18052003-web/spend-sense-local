import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type SpendSenseDb } from "../db/schema";
import { DomainError, type DomainErrorCode } from "../domain/errors";
import { createLedger, type Ledger } from "./ledger";

let dbCounter = 0;
let db: SpendSenseDb;
let ledger: Ledger;
let clock: Date;

/** Every test gets its own empty database and a clock it controls. */
async function setup(opts: { timeZone?: string; startingBalanceCents?: number; createProfile?: boolean } = {}) {
  db = createDb(`test-${++dbCounter}-${Math.random()}`);
  clock = new Date("2026-12-28T10:00:00Z");
  ledger = createLedger(db, { now: () => clock });
  if (opts.createProfile !== false) {
    await ledger.createProfile({
      name: "Dhruv",
      currency: "inr",
      timeZone: opts.timeZone ?? "UTC",
      startingBalanceCents: opts.startingBalanceCents ?? 100000,
    });
  }
}

async function expectCode(promise: Promise<unknown>, code: DomainErrorCode) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, `expected DomainError ${code}`).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
}

const coffee = (over: Record<string, unknown> = {}) => ({ label: "Coffee", amountCents: 5000, categoryId: "food_groceries", ...over });

beforeEach(() => setup());

describe("profile and wallet", () => {
  it("creates a profile and a wallet holding the starting amount", async () => {
    const profile = await ledger.getProfile();
    expect(profile).toMatchObject({ name: "Dhruv", currency: "INR", timeZone: "UTC", startingBalanceCents: 100000 });
    expect(await ledger.getBalanceCents()).toBe(100000);
  });

  it("validates the profile", async () => {
    await setup({ createProfile: false });
    await expectCode(ledger.createProfile({ name: "  ", currency: "INR" }), "invalid_name");
    await expectCode(ledger.createProfile({ name: "A", currency: "R" }), "invalid_currency");
    await expectCode(ledger.createProfile({ name: "A", currency: "US$" }), "invalid_currency");
    await expectCode(ledger.createProfile({ name: "A", currency: "INR", timeZone: "Mars/Phobos" }), "invalid_time_zone");
    await expectCode(ledger.createProfile({ name: "A", currency: "INR", startingBalanceCents: -1 }), "invalid_amount");
    await expectCode(ledger.createProfile({ name: "A", currency: "INR", startingBalanceCents: 1.5 }), "invalid_amount");
    expect(await ledger.getProfile()).toBeUndefined(); // nothing half-created
  });

  it("allows only one profile", async () => {
    await expectCode(ledger.createProfile({ name: "Again", currency: "EUR" }), "profile_exists");
    expect((await ledger.getProfile())?.name).toBe("Dhruv");
  });

  it("updates name, currency and time zone only with valid values", async () => {
    await ledger.updateProfile({ currency: "eur", timeZone: "Europe/Rome", name: " D " });
    expect(await ledger.getProfile()).toMatchObject({ currency: "EUR", timeZone: "Europe/Rome", name: "D" });
    await expectCode(ledger.updateProfile({ timeZone: "nope" }), "invalid_time_zone");
    await expectCode(ledger.updateProfile({ currency: "1" }), "invalid_currency");
    expect((await ledger.getProfile())?.currency).toBe("EUR");
  });

  it("refuses money actions before setup", async () => {
    await setup({ createProfile: false });
    await expectCode(ledger.addExpense(coffee()), "no_profile");
    await expectCode(ledger.addIncome({ amountCents: 100 }), "no_profile");
  });
});

describe("adding expenses", () => {
  it("saves the expense, lowers the balance and returns both", async () => {
    const { expense, balanceCents } = await ledger.addExpense(coffee());
    expect(expense).toMatchObject({ rawLabel: "coffee", categoryId: "food_groceries", amountCents: 5000, spentAt: "2026-12-28" });
    expect(balanceCents).toBe(95000);
    expect(await ledger.getBalanceCents()).toBe(95000);
  });

  it("uses the user's own 'today', not the server's", async () => {
    await setup({ timeZone: "Pacific/Kiritimati" }); // UTC+14: already the 29th
    clock = new Date("2026-12-28T20:00:00Z");
    const { expense } = await ledger.addExpense(coffee());
    expect(expense.spentAt).toBe("2026-12-29");
  });

  it("creates a new category the first time it is used", async () => {
    await ledger.addExpense(coffee({ categoryId: "pet_care", categoryDescription: " Pets " }));
    const cats = await ledger.listCategories();
    expect(cats.find((c) => c.id === "pet_care")).toEqual({ id: "pet_care", description: "Pets" });
  });

  it("keeps an existing category's description", async () => {
    await ledger.addExpense(coffee({ categoryDescription: "changed" }));
    const cat = (await ledger.listCategories()).find((c) => c.id === "food_groceries");
    expect(cat?.description).toBe("Household grocery items like rice, wheat, pulses");
  });

  it("rejects bad input and changes nothing", async () => {
    const bad: [Record<string, unknown>, DomainErrorCode][] = [
      [{ amountCents: 0 }, "invalid_amount"],
      [{ amountCents: -5 }, "invalid_amount"],
      [{ amountCents: 1.5 }, "invalid_amount"],
      [{ amountCents: Number.NaN }, "invalid_amount"],
      [{ amountCents: 10_000_000_000 }, "invalid_amount"],
      [{ label: "   " }, "invalid_label"],
      [{ label: "x".repeat(256) }, "invalid_label"],
      [{ categoryId: "Pet Care" }, "invalid_category"],
      [{ spentAt: "2025-02-29" }, "invalid_date"],
      [{ spentAt: "2026-12-29" }, "future_date"],
    ];
    for (const [over, code] of bad) await expectCode(ledger.addExpense(coffee(over)), code);
    expect(await ledger.getBalanceCents()).toBe(100000);
    expect((await ledger.listExpenses()).count).toBe(0);
  });

  it("accepts today and past dates", async () => {
    await ledger.addExpense(coffee({ spentAt: "2026-12-28" }));
    await ledger.addExpense(coffee({ spentAt: "2020-02-29" }));
    expect((await ledger.listExpenses()).count).toBe(2);
  });

  it("does not half-save when something fails inside the transaction", async () => {
    // Make the wallet write fail after the expense row was written.
    const failing = vi.spyOn(db.wallet, "put").mockRejectedValue(new Error("disk full"));
    await expect(ledger.addExpense(coffee())).rejects.toThrow("disk full");
    failing.mockRestore();
    expect((await ledger.listExpenses()).count).toBe(0);
    expect(await ledger.getBalanceCents()).toBe(100000);
    expect((await ledger.checkIntegrity()).ok).toBe(true);
  });
});

describe("income", () => {
  it("raises the balance and records the source", async () => {
    const { income, balanceCents } = await ledger.addIncome({ source: " Salary ", amountCents: 2500000 });
    expect(income).toMatchObject({ source: "salary", amountCents: 2500000, receivedAt: "2026-12-28" });
    expect(balanceCents).toBe(2600000);
  });

  it("defaults the source and rejects bad amounts", async () => {
    expect((await ledger.addIncome({ amountCents: 100 })).income.source).toBe("income");
    await expectCode(ledger.addIncome({ amountCents: 0 }), "invalid_amount");
    await expectCode(ledger.addIncome({ amountCents: 100, receivedAt: "2027-01-01" }), "future_date");
    expect(await ledger.getBalanceCents()).toBe(100100);
  });
});

describe("editing an expense", () => {
  it("raising the amount lowers the balance by the difference", async () => {
    const { expense } = await ledger.addExpense(coffee());
    const r = await ledger.updateExpense(expense.id, { amountCents: 10000 });
    expect(r.balanceCents).toBe(90000);
    expect(r.expense.amountCents).toBe(10000);
    expect(r.note).toBe('Edited "coffee": amount INR 50.00 → INR 100.00. Balance: INR 900.00.');
  });

  it("lowering the amount raises the balance", async () => {
    const { expense } = await ledger.addExpense(coffee());
    expect((await ledger.updateExpense(expense.id, { amountCents: 2050 })).balanceCents).toBe(97950);
  });

  it("changing other fields leaves the balance alone and lists each change in the note", async () => {
    const { expense } = await ledger.addExpense(coffee());
    const r = await ledger.updateExpense(expense.id, { rawLabel: " Latte ", categoryId: "food_meals", spentAt: "2026-12-27" });
    expect(r.expense).toMatchObject({ rawLabel: "latte", categoryId: "food_meals", spentAt: "2026-12-27", amountCents: 5000 });
    expect(r.balanceCents).toBe(95000);
    expect(r.note).toContain('item "coffee" → "latte"');
    expect(r.note).toContain("category food_groceries → food_meals");
    expect(r.note).toContain("date 2026-12-28 → 2026-12-27");
  });

  it("adds the note to the chat history", async () => {
    const { expense } = await ledger.addExpense(coffee());
    await ledger.updateExpense(expense.id, { amountCents: 10000 });
    const messages = await ledger.listMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ role: "assistant" });
    expect(messages[0]?.content).toMatch(/^Edited "coffee"/);
  });

  it("makes no note and no message when nothing changed", async () => {
    const { expense } = await ledger.addExpense(coffee());
    const r = await ledger.updateExpense(expense.id, { amountCents: 5000, rawLabel: "coffee" });
    expect(r.note).toBeNull();
    expect(await ledger.listMessages()).toHaveLength(0);
    expect((await ledger.updateExpense(expense.id, {})).note).toBeNull();
  });

  it("rejects invalid edits and leaves everything unchanged", async () => {
    const { expense } = await ledger.addExpense(coffee());
    const bad: [Record<string, unknown>, DomainErrorCode][] = [
      [{ amountCents: -1 }, "invalid_amount"],
      [{ amountCents: 0 }, "invalid_amount"],
      [{ rawLabel: "  " }, "invalid_label"],
      [{ categoryId: "nope_not_here" }, "unknown_category"],
      [{ categoryId: "Bad Id" }, "invalid_category"],
      [{ spentAt: "2026-12-29" }, "future_date"],
      [{ spentAt: "14-06" }, "invalid_date"],
    ];
    for (const [changes, code] of bad) await expectCode(ledger.updateExpense(expense.id, changes), code);
    // A valid change next to an invalid one must not be applied either.
    await expectCode(ledger.updateExpense(expense.id, { amountCents: 9999, categoryId: "nope_not_here" }), "unknown_category");
    expect((await db.expenses.get(expense.id))?.amountCents).toBe(5000);
    expect(await ledger.getBalanceCents()).toBe(95000);
    expect(await ledger.listMessages()).toHaveLength(0);
  });

  it("reports an unknown expense", async () => {
    await expectCode(ledger.updateExpense(999, { amountCents: 100 }), "not_found");
  });
});

describe("deleting an expense", () => {
  it("returns the money, removes the row and notes it in the chat", async () => {
    const { expense } = await ledger.addExpense(coffee());
    const r = await ledger.deleteExpense(expense.id);
    expect(r.balanceCents).toBe(100000);
    expect(r.note).toBe('Deleted "coffee" (INR 50.00). Balance: INR 1000.00.');
    expect(await db.expenses.get(expense.id)).toBeUndefined();
    expect((await ledger.listMessages())[0]?.content).toBe(r.note);
  });

  it("never refunds twice", async () => {
    const { expense } = await ledger.addExpense(coffee());
    await ledger.deleteExpense(expense.id);
    await expectCode(ledger.deleteExpense(expense.id), "not_found");
    expect(await ledger.getBalanceCents()).toBe(100000);
  });
});

describe("listing and querying", () => {
  async function seed() {
    await ledger.addExpense(coffee({ label: "old", amountCents: 99900, spentAt: "2026-11-01" }));
    await ledger.addExpense(coffee({ label: "chips", amountCents: 5000, categoryId: "food_packaged_snacks", spentAt: "2026-12-28" }));
    await ledger.addExpense(coffee({ label: "lunch", amountCents: 15000, categoryId: "food_meals", spentAt: "2026-12-28" }));
    await ledger.addExpense(coffee({ label: "cab", amountCents: 30000, categoryId: "transport_taxi", spentAt: "2026-12-28" }));
  }

  it("lists newest first, using the newest entry first for the same date", async () => {
    await seed();
    const { count, results } = await ledger.listExpenses();
    expect(count).toBe(4);
    expect(results.map((e) => e.rawLabel)).toEqual(["cab", "lunch", "chips", "old"]);
  });

  it("pages and clamps odd limits", async () => {
    await seed();
    expect((await ledger.listExpenses({ limit: 2, offset: 1 })).results.map((e) => e.rawLabel)).toEqual(["lunch", "chips"]);
    for (const limit of [0, -5, 99999, Number.NaN, Infinity]) {
      const r = await ledger.listExpenses({ limit });
      expect(r.results.length, `limit ${limit}`).toBeGreaterThan(0);
    }
    expect((await ledger.listExpenses({ offset: -4 })).results).toHaveLength(4);
    expect((await ledger.listExpenses({ offset: Number.NaN })).results).toHaveLength(4);
    expect((await ledger.query({ limit: Number.NaN })).items).toHaveLength(4);
    expect(await ledger.listMessages(Number.NaN)).toEqual([]);
    expect((await ledger.listExpenses({ offset: 100 })).results).toHaveLength(0);
  });

  it("totals a date range", async () => {
    await seed();
    const r = await ledger.query({ start: "2026-12-01", end: "2026-12-28" });
    expect(r.totalCents).toBe(50000);
    expect(r.count).toBe(3);
    expect(r.byCategory[0]).toEqual({ categoryId: "transport_taxi", totalCents: 30000, count: 1 });
  });

  it("totals chosen categories and treats an empty list as 'nothing matched'", async () => {
    await seed();
    expect((await ledger.query({ categoryIds: ["food_packaged_snacks", "food_meals"] })).totalCents).toBe(20000);
    expect((await ledger.query({ categoryIds: [] })).totalCents).toBe(0);
    expect((await ledger.query()).totalCents).toBe(149900);
  });

  it("includes the boundary days and excludes others", async () => {
    await seed();
    expect((await ledger.query({ start: "2026-11-01", end: "2026-11-01" })).count).toBe(1);
    expect((await ledger.query({ start: "2026-11-02", end: "2026-12-27" })).count).toBe(0);
  });

  it("caps the list and says so", async () => {
    for (let i = 0; i < 60; i++) await ledger.addExpense(coffee({ amountCents: 100 }));
    const r = await ledger.query({ limit: 50 });
    expect(r.items).toHaveLength(50);
    expect(r.count).toBe(60);
    expect(r.truncated).toBe(true);
    expect(r.totalCents).toBe(6000);
  });

  it("rejects bad dates", async () => {
    await expectCode(ledger.query({ start: "tomorrow" }), "invalid_date");
    await expectCode(ledger.query({ end: "2026-02-30" }), "invalid_date");
  });
});

describe("follow-up memory", () => {
  const ask = () => ledger.rememberPending({ kind: "expense", rawLabel: "coffee", sourceMessage: "Bought coffee" });

  it("remembers the open question", async () => {
    await ask();
    expect(await ledger.getActivePending()).toMatchObject({ kind: "expense", rawLabel: "coffee", amountCents: null, sourceMessage: "Bought coffee" });
  });

  it("forgets it after 10 minutes", async () => {
    await ask();
    clock = new Date(clock.getTime() + 9 * 60_000);
    expect(await ledger.getActivePending()).toBeDefined();
    clock = new Date(clock.getTime() + 2 * 60_000);
    expect(await ledger.getActivePending()).toBeUndefined();
    expect(await db.pending.count()).toBe(0);
  });

  it("keeps only the newest question", async () => {
    await ask();
    await ledger.rememberPending({ kind: "expense", rawLabel: "tea", sourceMessage: "Bought tea" });
    expect((await ledger.getActivePending())?.rawLabel).toBe("tea");
    expect(await db.pending.count()).toBe(1);
  });

  it("is cleared when an expense or income is saved", async () => {
    await ask();
    await ledger.addExpense(coffee());
    expect(await ledger.getActivePending()).toBeUndefined();
    await ledger.rememberPending({ kind: "income", sourceMessage: "Salary aayi" });
    await ledger.addIncome({ amountCents: 100 });
    expect(await ledger.getActivePending()).toBeUndefined();
  });

  it("can be cleared by hand", async () => {
    await ask();
    await ledger.clearPending();
    expect(await ledger.getActivePending()).toBeUndefined();
  });
});

describe("chat history", () => {
  it("returns the last messages oldest first", async () => {
    for (let i = 1; i <= 5; i++) await ledger.addMessage(i % 2 ? "user" : "assistant", `m${i}`);
    expect((await ledger.listMessages(3)).map((m) => m.content)).toEqual(["m3", "m4", "m5"]);
    expect((await ledger.listMessages()).map((m) => m.content)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });
});

describe("categories", () => {
  it("starts with the seed set, including the catch-all", async () => {
    const ids = (await ledger.listCategories()).map((c) => c.id);
    expect(ids).toHaveLength(13);
    expect(ids).toContain("miscellaneous");
    expect(ids).toEqual([...ids].sort());
  });
});

describe("the balance can never drift", () => {
  /** Small seeded random generator so a failure can be reproduced. */
  function rng(seed: number) {
    return () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }

  it("equals starting amount + income - expenses after any mix of actions", async () => {
    for (const seed of [1, 2, 3]) {
      await setup({ startingBalanceCents: 50000 });
      const rand = rng(seed);
      const ids: number[] = [];
      const cats = ["food_meals", "transport_bus", "miscellaneous", "brand_new"];

      for (let step = 0; step < 120; step++) {
        const roll = rand();
        const cents = 1 + Math.floor(rand() * 50000);
        if (roll < 0.35) {
          const r = await ledger.addExpense({ label: `item${step}`, amountCents: cents, categoryId: cats[Math.floor(rand() * cats.length)]! });
          ids.push(r.expense.id);
        } else if (roll < 0.5) {
          await ledger.addIncome({ source: "pay", amountCents: cents });
        } else if (roll < 0.75 && ids.length) {
          await ledger.updateExpense(ids[Math.floor(rand() * ids.length)]!, { amountCents: cents });
        } else if (roll < 0.9 && ids.length) {
          await ledger.deleteExpense(ids.splice(Math.floor(rand() * ids.length), 1)[0]!);
        } else {
          // Deliberately invalid actions must not disturb anything.
          await ledger.addExpense({ label: "", amountCents: cents, categoryId: "food_meals" }).catch(() => undefined);
          await ledger.updateExpense(ids[0] ?? 1, { amountCents: -cents }).catch(() => undefined);
        }
        const check = await ledger.checkIntegrity();
        expect(check.ok, `seed ${seed} step ${step}: expected ${check.expectedCents}, got ${check.actualCents}`).toBe(true);
      }
    }
  });
});
