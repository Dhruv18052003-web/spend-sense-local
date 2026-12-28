import { z } from "zod";

/** What one AI call returns for any chat message. Strict: every field is always present. */
export const entrySchema = z.object({
  intent: z.enum(["log_expense", "add_money", "query", "greeting", "chitchat"]),
  item: z.string().nullable(),
  amount: z.number().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  category_phrase: z.string().nullable(),
  time_range: z
    .object({
      type: z.enum(["today", "yesterday", "this_month", "last_month", "last_n_days"]),
      value: z.number().int().nullable(),
    })
    .nullable(),
  query_type: z.enum(["aggregate", "list", "boolean"]).nullable(),
  missing: z.array(z.enum(["item", "amount"])),
});
export type Entry = z.infer<typeof entrySchema>;

/** The same shape as JSON Schema, for OpenAI "strict" structured output. */
export const entryJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "item", "amount", "date", "category_phrase", "time_range", "query_type", "missing"],
  properties: {
    intent: { type: "string", enum: ["log_expense", "add_money", "query", "greeting", "chitchat"] },
    item: { type: ["string", "null"] },
    amount: { type: ["number", "null"] },
    date: { type: ["string", "null"], description: "YYYY-MM-DD, only if the user gave or implied a date" },
    category_phrase: { type: ["string", "null"], description: "spending category in a question, e.g. food" },
    time_range: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["type", "value"],
      properties: {
        type: { type: "string", enum: ["today", "yesterday", "this_month", "last_month", "last_n_days"] },
        value: { type: ["integer", "null"], description: "only for last_n_days" },
      },
    },
    query_type: { type: ["string", "null"], enum: ["aggregate", "list", "boolean", null] },
    missing: { type: "array", items: { type: "string", enum: ["item", "amount"] } },
  },
} as const;

export const SYSTEM_PROMPT = (today: string, timeZone: string) => `
You read one message sent to a personal expense-tracker chat and return JSON only.
Today is ${today} (time zone ${timeZone}).

intent:
- log_expense: the user spent money ("Chips 50", "kal auto 120")
- add_money: the user received money ("Salary aayi 25000")
- query: the user asks about past spending ("food ka kharcha last month?")
- greeting: hello and similar
- chitchat: anything else

Rules:
- item: short lowercase name of what was bought, no amount. null if unknown.
- amount: the number the user gave. null if missing. Never guess.
- date: YYYY-MM-DD only if the user gave or implied one ("kal" = yesterday). Otherwise null.
- missing: for log_expense, list "item" and/or "amount" if absent. For add_money, list "amount" if absent. Otherwise [].
- For query: set query_type, category_phrase (null if none) and time_range. Do not compute dates.
- Fields that do not apply are null.
`.trim();
