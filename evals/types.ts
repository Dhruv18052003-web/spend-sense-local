import type { Parsed } from "../src/ai/schema";

/** What we expect the model to return. Only the listed fields are checked. */
export interface Expectation {
  /** One intent, or a list when several are equally fine (greeting and chitchat both get a friendly reply). */
  intent: Parsed["intent"] | Parsed["intent"][];
  /** item must contain one of these words (case-insensitive). Use null to require "no item". */
  item?: string[] | null;
  amount?: number | null;
  /** YYYY-MM-DD, null for "no date", or "today-or-null" when both are acceptable. */
  date?: string | null | "today-or-null";
  missing?: ("item" | "amount")[];
  /** The category id must be one of these ids; include "NEW" to also accept a valid new id. "new" alone means a new id is required. */
  category?: string[] | "new";
  query?: {
    type: "aggregate" | "list" | "boolean" | "balance";
    range?: { type: string; value?: number | null } | null;
    /** The returned category_ids must equal this set. [] means "none". */
    ids?: string[];
  };
  /** true = a reply must be written, false = reply must be null. */
  reply?: boolean;
}

export interface EvalCase {
  id: string;
  group: string;
  message: string;
  expect: Expectation;
}
