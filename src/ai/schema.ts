import "../lib/zodSetup";
import { z } from "zod";

export const INTENTS = ["log_expense", "add_money", "query", "greeting", "chitchat"] as const;
export const QUERY_TYPES = ["aggregate", "list", "boolean", "balance"] as const;
export const RANGE_TYPES = ["today", "yesterday", "this_month", "last_month", "last_n_days"] as const;

/**
 * What one AI call returns for any message. Deliberately loose about VALUES (a bad date or a
 * negative amount must not throw the whole answer away) and strict about SHAPE. The rules in
 * the chat service decide what to do with the values.
 */
export const parsedSchema = z.object({
  intent: z.enum(INTENTS),
  item: z.string().nullable(),
  amount: z.number().nullable(),
  date: z.string().nullable(),
  category: z.object({ id: z.string(), description: z.string().nullable() }).nullable(),
  query: z
    .object({
      type: z.enum(QUERY_TYPES),
      time_range: z.object({ type: z.enum(RANGE_TYPES), value: z.number().nullable() }).nullable(),
      category_phrase: z.string().nullable(),
      category_ids: z.array(z.string()),
    })
    .nullable(),
  missing: z.array(z.enum(["item", "amount"])),
  reply: z.string().nullable(),
});
export type Parsed = z.infer<typeof parsedSchema>;

const nullable = (type: string) => ({ type: [type, "null"] });

/** The same shape as JSON Schema, for OpenAI strict structured output. A test keeps the two in step. */
export const parsedJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "item", "amount", "date", "category", "query", "missing", "reply"],
  properties: {
    intent: { type: "string", enum: [...INTENTS] },
    item: nullable("string"),
    amount: nullable("number"),
    date: nullable("string"),
    category: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["id", "description"],
      properties: { id: { type: "string" }, description: nullable("string") },
    },
    query: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["type", "time_range", "category_phrase", "category_ids"],
      properties: {
        type: { type: "string", enum: [...QUERY_TYPES] },
        time_range: {
          type: ["object", "null"],
          additionalProperties: false,
          required: ["type", "value"],
          properties: { type: { type: "string", enum: [...RANGE_TYPES] }, value: nullable("number") },
        },
        category_phrase: nullable("string"),
        category_ids: { type: "array", items: { type: "string" } },
      },
    },
    missing: { type: "array", items: { type: "string", enum: ["item", "amount"] } },
    reply: nullable("string"),
  },
} as const;
