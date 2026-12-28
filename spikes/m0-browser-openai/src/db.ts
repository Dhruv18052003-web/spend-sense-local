import Dexie, { type EntityTable } from "dexie";

export interface Setting {
  key: string;
  value: string;
}
export interface Expense {
  id?: number;
  item: string;
  amountCents: number;
  spentAt: string;
}

export const db = new Dexie("spend-sense-spike") as Dexie & {
  settings: EntityTable<Setting, "key">;
  expenses: EntityTable<Expense, "id">;
  wallet: EntityTable<{ id: number; balanceCents: number }, "id">;
};

db.version(1).stores({
  settings: "key",
  expenses: "++id, spentAt",
  wallet: "id",
});

/** Add an expense and lower the wallet in ONE transaction (all or nothing). */
export async function addExpense(item: string, amountCents: number, spentAt: string, failAfterInsert = false) {
  await db.transaction("rw", db.expenses, db.wallet, async () => {
    await db.expenses.add({ item, amountCents, spentAt });
    if (failAfterInsert) throw new Error("simulated failure");
    const wallet = (await db.wallet.get(1)) ?? { id: 1, balanceCents: 0 };
    await db.wallet.put({ id: 1, balanceCents: wallet.balanceCents - amountCents });
  });
}
