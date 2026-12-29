import Dexie, { type EntityTable } from "dexie";
import { SEED_CATEGORIES } from "../domain/categories";

export interface Profile {
  id: 1;
  name: string;
  currency: string;
  timeZone: string;
  startingBalanceCents: number;
  createdAt: number;
}
export interface Wallet {
  id: 1;
  balanceCents: number;
}
export interface Category {
  id: string;
  description: string;
}
export interface Expense {
  id: number;
  rawLabel: string;
  categoryId: string;
  amountCents: number;
  spentAt: string;
  createdAt: number;
}
export interface Income {
  id: number;
  source: string;
  amountCents: number;
  receivedAt: string;
  createdAt: number;
}
export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
}
/** A half-finished entry the app asked the user to complete ("How much did the coffee cost?"). */
export interface Pending {
  id: 1;
  kind: "expense" | "income";
  rawLabel: string;
  amountCents: number | null;
  spentAt: string | null;
  /** The category the AI chose for the item, so a later "50" does not need another AI call. */
  categoryId: string | null;
  categoryDescription: string | null;
  sourceMessage: string;
  updatedAt: number;
}
export interface Setting {
  key: string;
  value: string;
}

export type SpendSenseDb = Dexie & {
  profile: EntityTable<Profile, "id">;
  wallet: EntityTable<Wallet, "id">;
  categories: EntityTable<Category, "id">;
  expenses: EntityTable<Expense, "id">;
  income: EntityTable<Income, "id">;
  messages: EntityTable<ChatMessage, "id">;
  pending: EntityTable<Pending, "id">;
  settings: EntityTable<Setting, "key">;
};

/** A new database. Tests pass a unique name so each test starts empty. */
export function createDb(name = "spend-sense-local"): SpendSenseDb {
  const db = new Dexie(name) as SpendSenseDb;
  db.version(1).stores({
    profile: "id",
    wallet: "id",
    categories: "id",
    expenses: "++id, spentAt, categoryId",
    income: "++id, receivedAt",
    messages: "++id, createdAt",
    pending: "id",
    settings: "key",
  });
  db.on("populate", (tx) => {
    void tx.table("categories").bulkAdd(SEED_CATEGORIES.map((c) => ({ ...c })));
  });
  return db;
}
