import { isValidCategoryId } from "../domain/categories";
import { detectTimeZone, isValidIsoDate, isValidTimeZone, todayInZone, type IsoDate } from "../domain/dates";
import { DomainError } from "../domain/errors";
import { MAX_CENTS } from "../domain/money";
import { describeDelete, describeEdit, type ExpenseSnapshot } from "../domain/notes";
import type { ChatMessage, Category, Expense, Income, Pending, Profile, SpendSenseDb } from "../db/schema";

export interface LedgerOptions {
  /** Injected so tests can control "now". */
  now?: () => Date;
  /** How long a follow-up question stays open. */
  pendingTtlMs?: number;
}

const DEFAULT_PENDING_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 200;
const MAX_LABEL_CHARS = 255;

/** Keeps a number inside [min, max]. NaN, Infinity and other junk fall back to `fallback`. */
const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), min), max) : fallback;

function cleanLabel(value: unknown): string {
  const label = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!label) throw new DomainError("invalid_label", "The item cannot be empty.");
  if (label.length > MAX_LABEL_CHARS) throw new DomainError("invalid_label", "The item name is too long.");
  return label;
}

function checkCents(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_CENTS) {
    throw new DomainError("invalid_amount", "The amount must be more than 0.");
  }
  return value;
}

function checkCategoryId(value: unknown): string {
  if (!isValidCategoryId(value)) {
    throw new DomainError("invalid_category", "Category ids are lowercase letters, digits and underscores.");
  }
  return value;
}

export interface QueryInput {
  /** undefined = every category. An empty list = nothing (the question matched no category). */
  categoryIds?: readonly string[];
  start?: IsoDate;
  end?: IsoDate;
  limit?: number;
}

export interface QueryResult {
  totalCents: number;
  count: number;
  byCategory: { categoryId: string; totalCents: number; count: number }[];
  items: Expense[];
  truncated: boolean;
}

export type ExpenseChanges = Partial<Pick<Expense, "rawLabel" | "amountCents" | "categoryId" | "spentAt">>;

export function createLedger(db: SpendSenseDb, options: LedgerOptions = {}) {
  const now = options.now ?? (() => new Date());
  const pendingTtlMs = options.pendingTtlMs ?? DEFAULT_PENDING_TTL_MS;

  async function requireProfile(): Promise<Profile> {
    const profile = await db.profile.get(1);
    if (!profile) throw new DomainError("no_profile", "Finish setup first.");
    return profile;
  }

  const todayFor = (profile: Profile): IsoDate => todayInZone(now(), profile.timeZone);

  function checkNotFuture(date: unknown, today: IsoDate): IsoDate {
    if (!isValidIsoDate(date)) throw new DomainError("invalid_date", "Use a real date (YYYY-MM-DD).");
    if (date > today) throw new DomainError("future_date", "The date cannot be in the future.");
    return date;
  }

  async function adjustBalance(deltaCents: number): Promise<number> {
    const wallet = (await db.wallet.get(1)) ?? { id: 1 as const, balanceCents: 0 };
    const balanceCents = wallet.balanceCents + deltaCents;
    await db.wallet.put({ id: 1, balanceCents });
    return balanceCents;
  }

  const snapshot = (e: Expense): ExpenseSnapshot => ({
    rawLabel: e.rawLabel,
    amountCents: e.amountCents,
    spentAt: e.spentAt,
    categoryId: e.categoryId,
  });

  async function addMessageInTx(role: ChatMessage["role"], content: string): Promise<void> {
    await db.messages.add({ role, content, createdAt: now().getTime() } as ChatMessage);
  }

  return {
    // ---- profile ----------------------------------------------------------------
    getProfile: () => db.profile.get(1),

    async createProfile(input: { name: string; currency: string; timeZone?: string; startingBalanceCents?: number }): Promise<Profile> {
      const name = input.name?.trim();
      if (!name || name.length > 150) throw new DomainError("invalid_name", "Enter your name.");
      const currency = input.currency?.trim().toUpperCase();
      if (!/^[A-Z]{3,5}$/.test(currency ?? "")) {
        throw new DomainError("invalid_currency", "Currency must be 3 to 5 letters, for example INR.");
      }
      const timeZone = input.timeZone ?? detectTimeZone();
      if (!isValidTimeZone(timeZone)) throw new DomainError("invalid_time_zone", "Unknown time zone. Use a name like Europe/Rome.");
      const starting = input.startingBalanceCents ?? 0;
      if (!Number.isInteger(starting) || starting < 0 || starting > MAX_CENTS) {
        throw new DomainError("invalid_amount", "The starting amount cannot be negative.");
      }
      const profile: Profile = { id: 1, name, currency: currency!, timeZone, startingBalanceCents: starting, createdAt: now().getTime() };
      await db.transaction("rw", db.profile, db.wallet, async () => {
        if (await db.profile.get(1)) throw new DomainError("profile_exists", "A profile already exists on this device.");
        await db.profile.add(profile);
        await db.wallet.put({ id: 1, balanceCents: starting });
      });
      return profile;
    },

    async updateProfile(changes: { name?: string; currency?: string; timeZone?: string }): Promise<Profile> {
      const profile = await requireProfile();
      const next = { ...profile };
      if (changes.name !== undefined) {
        const name = changes.name.trim();
        if (!name || name.length > 150) throw new DomainError("invalid_name", "Enter your name.");
        next.name = name;
      }
      if (changes.currency !== undefined) {
        const currency = changes.currency.trim().toUpperCase();
        if (!/^[A-Z]{3,5}$/.test(currency)) throw new DomainError("invalid_currency", "Currency must be 3 to 5 letters.");
        next.currency = currency;
      }
      if (changes.timeZone !== undefined) {
        if (!isValidTimeZone(changes.timeZone)) throw new DomainError("invalid_time_zone", "Unknown time zone.");
        next.timeZone = changes.timeZone;
      }
      await db.profile.put(next);
      return next;
    },

    /** "What day is it for this user?" Falls back to the browser's zone before setup. */
    async today(): Promise<IsoDate> {
      const profile = await db.profile.get(1);
      return todayInZone(now(), profile?.timeZone ?? detectTimeZone());
    },

    // ---- wallet -----------------------------------------------------------------
    async getBalanceCents(): Promise<number> {
      return (await db.wallet.get(1))?.balanceCents ?? 0;
    },

    /** The balance must always equal starting amount + income - expenses. Used by tests and the backup check. */
    async checkIntegrity(): Promise<{ ok: boolean; expectedCents: number; actualCents: number }> {
      const profile = await requireProfile();
      const [income, expenses, actual] = await Promise.all([
        db.income.toArray(),
        db.expenses.toArray(),
        db.wallet.get(1),
      ]);
      const expectedCents =
        profile.startingBalanceCents +
        income.reduce((sum, i) => sum + i.amountCents, 0) -
        expenses.reduce((sum, e) => sum + e.amountCents, 0);
      const actualCents = actual?.balanceCents ?? 0;
      return { ok: expectedCents === actualCents, expectedCents, actualCents };
    },

    // ---- categories -------------------------------------------------------------
    listCategories: (): Promise<Category[]> => db.categories.orderBy("id").toArray(),

    // ---- expenses ---------------------------------------------------------------
    async addExpense(input: {
      label: string;
      amountCents: number;
      categoryId: string;
      /** Used only if the category is new. */
      categoryDescription?: string;
      spentAt?: IsoDate;
    }): Promise<{ expense: Expense; balanceCents: number }> {
      const rawLabel = cleanLabel(input.label);
      const amountCents = checkCents(input.amountCents);
      const categoryId = checkCategoryId(input.categoryId);
      const profile = await requireProfile();
      const today = todayFor(profile);
      const spentAt = input.spentAt === undefined ? today : checkNotFuture(input.spentAt, today);

      return db.transaction("rw", db.expenses, db.wallet, db.categories, db.pending, async () => {
        if (!(await db.categories.get(categoryId))) {
          await db.categories.add({ id: categoryId, description: (input.categoryDescription ?? "").trim() });
        }
        const id = (await db.expenses.add({ rawLabel, categoryId, amountCents, spentAt, createdAt: now().getTime() } as Expense)) as number;
        const balanceCents = await adjustBalance(-amountCents);
        await db.pending.delete(1);
        return { expense: (await db.expenses.get(id))!, balanceCents };
      });
    },

    async updateExpense(id: number, changes: ExpenseChanges): Promise<{ expense: Expense; balanceCents: number; note: string | null }> {
      const profile = await requireProfile();
      const today = todayFor(profile);
      const clean: ExpenseChanges = {};
      if (changes.rawLabel !== undefined) clean.rawLabel = cleanLabel(changes.rawLabel);
      if (changes.amountCents !== undefined) clean.amountCents = checkCents(changes.amountCents);
      if (changes.categoryId !== undefined) clean.categoryId = checkCategoryId(changes.categoryId);
      if (changes.spentAt !== undefined) clean.spentAt = checkNotFuture(changes.spentAt, today);

      return db.transaction("rw", db.expenses, db.wallet, db.categories, db.messages, async () => {
        const before = await db.expenses.get(id);
        if (!before) throw new DomainError("not_found", "That expense no longer exists.");
        if (clean.categoryId !== undefined && !(await db.categories.get(clean.categoryId))) {
          throw new DomainError("unknown_category", "Unknown category.");
        }
        const after: Expense = { ...before, ...clean };
        await db.expenses.put(after);
        const balanceCents = await adjustBalance(-(after.amountCents - before.amountCents));
        const note = describeEdit(snapshot(before), snapshot(after), profile.currency, balanceCents);
        if (note) await addMessageInTx("assistant", note);
        return { expense: after, balanceCents, note };
      });
    },

    async deleteExpense(id: number): Promise<{ balanceCents: number; note: string }> {
      const profile = await requireProfile();
      return db.transaction("rw", db.expenses, db.wallet, db.messages, async () => {
        const expense = await db.expenses.get(id);
        if (!expense) throw new DomainError("not_found", "That expense no longer exists.");
        const balanceCents = await adjustBalance(expense.amountCents);
        await db.expenses.delete(id);
        const note = describeDelete(expense.rawLabel, expense.amountCents, profile.currency, balanceCents);
        await addMessageInTx("assistant", note);
        return { balanceCents, note };
      });
    },

    /** Newest first, with a stable order for the same date. */
    async listExpenses(input: { limit?: number; offset?: number } = {}): Promise<{ count: number; results: Expense[] }> {
      const limit = clamp(input.limit ?? DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT, DEFAULT_LIST_LIMIT);
      const offset = clamp(input.offset ?? 0, 0, Number.MAX_SAFE_INTEGER, 0);
      const count = await db.expenses.count();
      const results = await db.expenses.orderBy("spentAt").reverse().offset(offset).limit(limit).toArray();
      return { count, results };
    },

    /** Totals and a list for a question like "food ka kharcha last month?". */
    async query(input: QueryInput = {}): Promise<QueryResult> {
      if (input.start !== undefined && !isValidIsoDate(input.start)) throw new DomainError("invalid_date", "Bad start date.");
      if (input.end !== undefined && !isValidIsoDate(input.end)) throw new DomainError("invalid_date", "Bad end date.");
      const limit = clamp(input.limit ?? DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT, DEFAULT_LIST_LIMIT);

      let rows = await db.expenses.orderBy("spentAt").reverse().toArray();
      if (input.start !== undefined) rows = rows.filter((e) => e.spentAt >= input.start!);
      if (input.end !== undefined) rows = rows.filter((e) => e.spentAt <= input.end!);
      if (input.categoryIds !== undefined) {
        const allowed = new Set(input.categoryIds);
        rows = rows.filter((e) => allowed.has(e.categoryId));
      }

      const byCat = new Map<string, { totalCents: number; count: number }>();
      let totalCents = 0;
      for (const e of rows) {
        totalCents += e.amountCents;
        const entry = byCat.get(e.categoryId) ?? { totalCents: 0, count: 0 };
        entry.totalCents += e.amountCents;
        entry.count += 1;
        byCat.set(e.categoryId, entry);
      }
      return {
        totalCents,
        count: rows.length,
        byCategory: [...byCat].map(([categoryId, v]) => ({ categoryId, ...v })).sort((a, b) => b.totalCents - a.totalCents),
        items: rows.slice(0, limit),
        truncated: rows.length > limit,
      };
    },

    // ---- income -----------------------------------------------------------------
    async addIncome(input: { source?: string; amountCents: number; receivedAt?: IsoDate }): Promise<{ income: Income; balanceCents: number }> {
      const amountCents = checkCents(input.amountCents);
      const source = (input.source ?? "").trim().toLowerCase() || "income";
      const profile = await requireProfile();
      const today = todayFor(profile);
      const receivedAt = input.receivedAt === undefined ? today : checkNotFuture(input.receivedAt, today);

      return db.transaction("rw", db.income, db.wallet, db.pending, async () => {
        const id = (await db.income.add({ source, amountCents, receivedAt, createdAt: now().getTime() } as Income)) as number;
        const balanceCents = await adjustBalance(amountCents);
        await db.pending.delete(1);
        return { income: (await db.income.get(id))!, balanceCents };
      });
    },

    // ---- follow-up memory ("Bought coffee" -> "How much?" -> "50") ----------------
    async rememberPending(input: {
      kind: Pending["kind"];
      sourceMessage: string;
      rawLabel?: string;
      amountCents?: number | null;
      spentAt?: IsoDate | null;
      categoryId?: string | null;
      categoryDescription?: string | null;
    }): Promise<void> {
      await db.pending.put({
        id: 1,
        kind: input.kind,
        rawLabel: input.rawLabel ?? "",
        amountCents: input.amountCents ?? null,
        spentAt: input.spentAt ?? null,
        categoryId: input.categoryId ?? null,
        categoryDescription: input.categoryDescription ?? null,
        sourceMessage: input.sourceMessage,
        updatedAt: now().getTime(),
      });
    },

    /** The open question, or undefined. An expired one is deleted. */
    async getActivePending(): Promise<Pending | undefined> {
      const pending = await db.pending.get(1);
      if (!pending) return undefined;
      if (now().getTime() - pending.updatedAt > pendingTtlMs) {
        await db.pending.delete(1);
        return undefined;
      }
      return pending;
    },

    clearPending: () => db.pending.delete(1),

    // ---- chat history -----------------------------------------------------------
    async addMessage(role: ChatMessage["role"], content: string): Promise<ChatMessage> {
      const id = (await db.messages.add({ role, content, createdAt: now().getTime() } as ChatMessage)) as number;
      return (await db.messages.get(id))!;
    },

    /** The last `limit` messages, oldest first. */
    async listMessages(limit = DEFAULT_LIST_LIMIT): Promise<ChatMessage[]> {
      const rows = await db.messages.orderBy("id").reverse().limit(clamp(limit, 1, MAX_LIST_LIMIT, DEFAULT_LIST_LIMIT)).toArray();
      return rows.reverse();
    },
  };
}

export type Ledger = ReturnType<typeof createLedger>;
