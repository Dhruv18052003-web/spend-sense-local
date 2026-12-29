import { composeReply, type ReplyEvent } from "../ai/compose";
import { AI_ERROR_HELP, AiError, type AiErrorKind } from "../ai/openai";
import { parseMessage, type ParseInput } from "../ai/parse";
import type { Parsed } from "../ai/schema";
import type { Category, ChatMessage, Pending, Profile } from "../db/schema";
import { fallbackCategoryIds, isValidCategoryId, MISC_ID } from "../domain/categories";
import { isValidIsoDate, resolveTimeRange, type IsoDate } from "../domain/dates";
import { DomainError } from "../domain/errors";
import { formatMoney, parseAmountToCents } from "../domain/money";
import { parseBareAmount, parseItemCandidate } from "../domain/parse";
import type { Ledger } from "./ledger";
import type { Settings } from "./settings";

export const MAX_MESSAGE_CHARS = 1000;
export const MAX_CATEGORIES = 300;
const LIST_SHOWN = 15;
export const DEFAULT_MODEL = "gpt-6-luna";

/** The two things the chat needs from an AI. Tests replace this with a script. */
export interface AiPort {
  /** Reads a message. Throws AiError. */
  parse(input: ParseInput): Promise<Parsed>;
  /** Writes a reply in the user's language. Never throws. */
  compose(message: string, event: ReplyEvent): Promise<string>;
}

export function createOpenAiPort(settings: Settings): AiPort {
  const creds = async () => ({ apiKey: await settings.getApiKey(), model: (await settings.getModel()) ?? DEFAULT_MODEL });
  return {
    async parse(input) {
      const { apiKey, model } = await creds();
      if (!apiKey) throw new AiError("invalid_key", AI_ERROR_HELP.invalid_key);
      return (await parseMessage(apiKey, model, input)).parsed;
    },
    async compose(message, event) {
      const { apiKey, model } = await creds();
      return (await composeReply(apiKey, model, message, event)).text;
    },
  };
}

export type Effect = "expense_added" | "income_added" | "asked" | "answered" | "chat" | "rejected";
export type BlockedReason = "empty" | "too_long" | "busy" | "no_profile" | "no_key" | "locked";

export type SendResult =
  | { status: "ok"; effect: Effect; user: ChatMessage; assistant: ChatMessage }
  | { status: "blocked"; reason: BlockedReason; message: string }
  | { status: "error"; kind: AiErrorKind; message: string };

const TEXT = {
  noKey: "Add your OpenAI key in Settings to start chatting.",
  locked: "Your key is locked. Unlock it in Settings to chat.",
  noProfile: "Finish setup first.",
  empty: "Type a message first.",
  busy: "Still working on your last message.",
  chat: "I can log what you spend, add money you receive, and answer questions about your spending. Try: Chips 50, Salary aayi 25000, or food ka kharcha last month?",
  askAmount: "How much was it?",
  askItem: "What was it for?",
  askBoth: "What did you buy, and how much was it?",
  askIncomeAmount: "How much did you receive?",
  askPeriod: "For which period? Today, yesterday, this month, last month, or the last number of days?",
  badAmount: "That amount does not look right. Use a number above 0 and below 100,000,000.",
} as const;

const clean = (value: string | null | undefined, max = 255): string | null => {
  const v = value?.trim().toLowerCase().slice(0, max);
  return v ? v : null;
};

export function createChatService(deps: { ledger: Ledger; settings: Settings; ai: AiPort; maxCategories?: number }) {
  const { ledger, settings, ai } = deps;
  const maxCategories = deps.maxCategories ?? MAX_CATEGORIES;
  let busy = false;

  // ---- helpers ---------------------------------------------------------------
  const blocked = (reason: BlockedReason, message: string): SendResult => ({ status: "blocked", reason, message });

  /** Saves the exchange and returns it. Messages are saved only for a handled message, never for a failure. */
  async function respond(userText: string, reply: string, effect: Effect): Promise<SendResult> {
    const user = await ledger.addMessage("user", userText);
    const assistant = await ledger.addMessage("assistant", reply);
    return { status: "ok", effect, user, assistant };
  }

  /** A real, valid, non-future date, or undefined so the ledger uses today. Bad AI dates never reach the database. */
  function cleanDate(value: string | null | undefined, today: IsoDate): IsoDate | undefined {
    if (!value || !isValidIsoDate(value) || value > today) return undefined;
    return value;
  }

  function resolveCategory(choice: Parsed["category"], existing: readonly Category[]): { id: string; description?: string } {
    if (!choice) return { id: MISC_ID };
    const known = new Set(existing.map((c) => c.id));
    if (known.has(choice.id)) return { id: choice.id };
    const tidy = choice.id.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (known.has(tidy)) return { id: tidy };
    if (isValidCategoryId(tidy) && existing.length < maxCategories) return { id: tidy, description: (choice.description ?? "").trim().slice(0, 200) };
    return { id: MISC_ID };
  }

  function describePeriod(range: { type: string; value?: number | null }, dates: { start: IsoDate; end: IsoDate }): string {
    const span = `${dates.start} to ${dates.end}`;
    switch (range.type) {
      case "today":
        return "today";
      case "yesterday":
        return "yesterday";
      case "this_month":
        return `this month (${span})`;
      case "last_month":
        return `last month (${span})`;
      default:
        return `the last ${range.value} days (${span})`;
    }
  }

  async function saveExpense(a: { userText: string; source: string; label: string; cents: number; date?: IsoDate; category: { id: string; description?: string }; profile: Profile }) {
    const { expense, balanceCents } = await ledger.addExpense({
      label: a.label,
      amountCents: a.cents,
      categoryId: a.category.id,
      categoryDescription: a.category.description,
      spentAt: a.date,
    });
    const reply = await ai.compose(a.source, {
      event: "log_expense",
      item: expense.rawLabel,
      amount_text: formatMoney(a.cents, a.profile.currency),
      date: expense.spentAt,
      category: expense.categoryId,
      balance_text: formatMoney(balanceCents, a.profile.currency),
    });
    return respond(a.userText, reply, "expense_added");
  }

  async function saveIncome(a: { userText: string; source: string; sourceName: string | null; cents: number; date?: IsoDate; profile: Profile }) {
    const { balanceCents } = await ledger.addIncome({ source: a.sourceName ?? undefined, amountCents: a.cents, receivedAt: a.date });
    const reply = await ai.compose(a.source, {
      event: "add_money",
      amount_text: formatMoney(a.cents, a.profile.currency),
      balance_text: formatMoney(balanceCents, a.profile.currency),
    });
    return respond(a.userText, reply, "income_added");
  }

  // ---- a short reply that answers the app's last question ---------------------------
  async function followUp(text: string, pending: Pending, profile: Profile, today: IsoDate, categories: Category[]): Promise<SendResult | null> {
    if (pending.kind === "income") {
      const cents = parseBareAmount(text);
      if (cents === null) return null;
      return saveIncome({ userText: text, source: pending.sourceMessage, sourceName: clean(pending.rawLabel), cents, date: cleanDate(pending.spentAt, today), profile });
    }

    if (pending.amountCents === null) {
      const cents = parseBareAmount(text);
      if (cents === null) return null;
      const category = pending.categoryId ? { id: pending.categoryId, description: pending.categoryDescription ?? undefined } : { id: MISC_ID };
      return saveExpense({ userText: text, source: pending.sourceMessage, label: pending.rawLabel, cents, date: cleanDate(pending.spentAt, today), category, profile });
    }

    // The item was missing, and `text` should be it.
    const label = parseItemCandidate(text);
    if (!label) return null;
    let category: { id: string; description?: string } = { id: MISC_ID };
    if ((await settings.keyStatus()) !== "none" && (await settings.getApiKey())) {
      const asked = await ai.parse({
        message: `${label} ${pending.amountCents / 100}`,
        today,
        timeZone: profile.timeZone,
        categories,
      });
      category = asked.intent === "log_expense" ? resolveCategory(asked.category, categories) : { id: MISC_ID };
    }
    return saveExpense({ userText: text, source: pending.sourceMessage, label, cents: pending.amountCents, date: cleanDate(pending.spentAt, today), category, profile });
  }

  // ---- questions ------------------------------------------------------------------
  async function answerQuery(text: string, p: Parsed, profile: Profile, today: IsoDate, categories: Category[]): Promise<SendResult> {
    const q = p.query;
    if (!q) return respond(text, p.reply?.trim() || TEXT.chat, "chat");
    const money = (cents: number) => formatMoney(cents, profile.currency);

    if (q.type === "balance") {
      const reply = await ai.compose(text, { event: "query_balance", balance_text: money(await ledger.getBalanceCents()) });
      return respond(text, reply, "answered");
    }

    const range = q.time_range ? { type: q.time_range.type, value: q.time_range.value } : null;
    const dates = resolveTimeRange(range, today);
    if (!range || !dates) return respond(text, p.reply?.trim() || TEXT.askPeriod, "asked");

    const known = new Set(categories.map((c) => c.id));
    const phrase = q.category_phrase?.trim() || null;
    let categoryIds: string[] | undefined;
    if (phrase) {
      // The AI's pick PLUS every id whose words match the phrase. The AI sometimes forgets a related category it
      // invented earlier (food_beverages for "food"), and a money answer must not depend on that.
      const picked = q.category_ids.filter((id) => known.has(id));
      categoryIds = [...new Set([...picked, ...fallbackCategoryIds(phrase, [...known])])];
    }

    const result = await ledger.query({ categoryIds, start: dates.start, end: dates.end, limit: LIST_SHOWN });
    const period = describePeriod(range, dates);
    const base = { total_text: money(result.totalCents), count: result.count, period, category_phrase: phrase };

    let event: ReplyEvent;
    if (q.type === "list") {
      event = { event: "query_list", ...base, shown: result.items.length, items: result.items.map((e) => ({ item: e.rawLabel, amount_text: money(e.amountCents), date: e.spentAt })) };
    } else if (q.type === "boolean") {
      event = { event: "query_boolean", ...base, spent: result.count > 0 };
    } else {
      event = { event: "query_total", ...base, top_categories: result.byCategory.slice(0, 5).map((c) => ({ category: c.categoryId, total_text: money(c.totalCents) })) };
    }
    return respond(text, await ai.compose(text, event), "answered");
  }

  // ---- one message --------------------------------------------------------------------
  async function handle(text: string): Promise<SendResult> {
    const profile = await ledger.getProfile();
    if (!profile) return blocked("no_profile", TEXT.noProfile);
    const today = await ledger.today();
    const categories = await ledger.listCategories();

    // 1. Is this the answer to a question we asked? (no AI call needed for a plain number)
    const pending = await ledger.getActivePending();
    if (pending) {
      const done = await followUp(text, pending, profile, today, categories);
      if (done) return done;
      await ledger.clearPending(); // a different message: forget the old question
    }

    // 2. Everything else needs the AI.
    const keyStatus = await settings.keyStatus();
    if (keyStatus === "none") return blocked("no_key", TEXT.noKey);
    if (keyStatus === "protected-locked") return blocked("locked", TEXT.locked);

    const p = await ai.parse({ message: text, today, timeZone: profile.timeZone, categories });
    const askedReply = p.reply?.trim() || null;

    switch (p.intent) {
      case "greeting":
      case "chitchat":
        return respond(text, askedReply ?? TEXT.chat, "chat");

      case "query":
        return answerQuery(text, p, profile, today, categories);

      case "add_money": {
        const cents = p.amount === null ? null : parseAmountToCents(p.amount);
        if (p.amount !== null && cents === null) return respond(text, TEXT.badAmount, "rejected");
        const date = cleanDate(p.date, today);
        if (cents === null) {
          await ledger.rememberPending({ kind: "income", sourceMessage: text, rawLabel: clean(p.item) ?? "", spentAt: date ?? null });
          return respond(text, askedReply ?? TEXT.askIncomeAmount, "asked");
        }
        return saveIncome({ userText: text, source: text, sourceName: clean(p.item), cents, date, profile });
      }

      case "log_expense": {
        const label = clean(p.item);
        const cents = p.amount === null ? null : parseAmountToCents(p.amount);
        if (p.amount !== null && cents === null) return respond(text, TEXT.badAmount, "rejected");
        const date = cleanDate(p.date, today);
        const category = resolveCategory(p.category, categories);

        if (!label || cents === null) {
          // Remember a half-finished entry only when exactly one thing is missing, so a short reply can finish it.
          if (label || cents !== null) {
            await ledger.rememberPending({
              kind: "expense",
              sourceMessage: text,
              rawLabel: label ?? "",
              amountCents: cents,
              spentAt: date ?? null,
              categoryId: label ? category.id : null,
              categoryDescription: category.description ?? null,
            });
          }
          const fallbackQuestion = !label && cents === null ? TEXT.askBoth : !label ? TEXT.askItem : TEXT.askAmount;
          return respond(text, askedReply ?? fallbackQuestion, "asked");
        }
        return saveExpense({ userText: text, source: text, label, cents, date, category, profile });
      }
    }
  }

  return {
    /** Handles one chat message end to end. Never throws. */
    async send(raw: string): Promise<SendResult> {
      const text = (raw ?? "").trim();
      if (!text) return blocked("empty", TEXT.empty);
      if (text.length > MAX_MESSAGE_CHARS) return blocked("too_long", `Keep messages under ${MAX_MESSAGE_CHARS} characters.`);
      if (busy) return blocked("busy", TEXT.busy);

      busy = true;
      try {
        return await handle(text);
      } catch (e) {
        if (e instanceof AiError) return { status: "error", kind: e.kind, message: e.message };
        if (e instanceof DomainError) return { status: "error", kind: "unknown", message: e.message };
        return { status: "error", kind: "unknown", message: AI_ERROR_HELP.unknown };
      } finally {
        busy = false;
      }
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
