import { AI_ERROR_HELP, AiError, openaiRequest } from "./openai";

/** Everything the reply may mention, already formatted. The model is told to copy these, not calculate. */
export type ReplyEvent =
  | { event: "log_expense"; item: string; amount_text: string; date: string; category: string; balance_text: string }
  | { event: "add_money"; amount_text: string; balance_text: string }
  | { event: "query_balance"; balance_text: string }
  | { event: "query_total"; total_text: string; count: number; period: string; category_phrase: string | null; top_categories: { category: string; total_text: string }[] }
  | { event: "query_list"; total_text: string; count: number; shown: number; period: string; category_phrase: string | null; items: { item: string; amount_text: string; date: string }[] }
  | { event: "query_boolean"; spent: boolean; total_text: string; count: number; period: string; category_phrase: string | null };

const SYSTEM_PROMPT = `
You write the reply in a personal expense tracker chat. You receive the user's message and a JSON event with facts that are already worked out.

LANGUAGE (most important): reply in the SAME language and SAME script as the user's message. Hindi in Latin letters stays in Latin letters, Devanagari stays Devanagari, English stays English, mixed stays mixed. Do not translate.

CONTENT:
- Use ONLY the facts in the event. Copy every amount exactly as written in the event (for example "INR 50.00"). Never calculate, round, convert or invent numbers, dates or items.
- log_expense and add_money: confirm in one or two short sentences and mention the new balance.
- query_total: state the total for the period, and for a category if given. If there were none, say nothing was found.
- query_list: one short line, then each item on its own line as "item - amount - date". Mention if there are more than shown.
- query_boolean: answer yes or no first, then the total.
- query_balance: state the balance.
- No advice, no questions, no markdown, no emoji.
`.trim();

/** Digits in any script to plain 0-9, so a reply written with Devanagari numerals still counts. */
function plainDigits(text: string): string {
  return text.replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

/** "INR 1,250.50" -> 1250.5. null if there is no number. */
export function amountValue(text: string): number | null {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(text);
  return m ? Number(m[0].replace(/,/g, "")) : null;
}

/** True if the reply contains the number (so a wrong or missing amount is caught before the user sees it). */
export function mentionsAmount(reply: string, amountText: string): boolean {
  const wanted = amountValue(amountText);
  if (wanted === null) return true;
  const found = plainDigits(reply).match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return found.some((n) => Number(n.replace(/,/g, "")) === wanted);
}

/** The number that must appear in the reply, or null when there is nothing to check. */
function mustMention(event: ReplyEvent): string | null {
  switch (event.event) {
    case "log_expense":
    case "add_money":
      return event.amount_text;
    case "query_balance":
      return event.balance_text;
    case "query_total":
    case "query_list":
      return event.count > 0 ? event.total_text : null;
    case "query_boolean":
      return event.spent ? event.total_text : null;
  }
}

/** Plain English answer used if the AI is unavailable or gets a number wrong. Always correct. */
export function fallbackReply(event: ReplyEvent): string {
  const about = (phrase: string | null) => (phrase ? ` on ${phrase}` : "");
  switch (event.event) {
    case "log_expense":
      return `Noted: ${event.item} ${event.amount_text}. Balance: ${event.balance_text}.`;
    case "add_money":
      return `Added ${event.amount_text}. Balance: ${event.balance_text}.`;
    case "query_balance":
      return `Your balance is ${event.balance_text}.`;
    case "query_total":
      return event.count === 0 ? `No expenses found${about(event.category_phrase)} for ${event.period}.` : `You spent ${event.total_text}${about(event.category_phrase)} ${event.period} (${event.count} entries).`;
    case "query_list": {
      if (event.count === 0) return `No expenses found${about(event.category_phrase)} for ${event.period}.`;
      const lines = event.items.map((i) => `${i.item} - ${i.amount_text} - ${i.date}`);
      const more = event.count > event.shown ? `\n...and ${event.count - event.shown} more.` : "";
      return `Expenses${about(event.category_phrase)} ${event.period}: ${event.total_text} in total.\n${lines.join("\n")}${more}`;
    }
    case "query_boolean":
      return event.spent ? `Yes. You spent ${event.total_text}${about(event.category_phrase)} ${event.period}.` : `No. Nothing${about(event.category_phrase)} ${event.period}.`;
  }
}

export interface ComposeResult {
  text: string;
  /** true when the plain fallback was used instead of the AI's words */
  usedFallback: boolean;
}

/**
 * Writes the reply in the user's language. Never throws: if the AI fails, or its text is empty,
 * too long, or leaves out the amount, the correct plain-English fallback is returned.
 */
export async function composeReply(apiKey: string | null, model: string, message: string, event: ReplyEvent): Promise<ComposeResult> {
  const fallback: ComposeResult = { text: fallbackReply(event), usedFallback: true };
  if (!apiKey) return fallback;
  try {
    const body = (await openaiRequest("/chat/completions", apiKey, {
      method: "POST",
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: JSON.stringify({ user_message: message, event }) },
        ],
      }),
    })) as { choices?: { message?: { content?: unknown } }[] } | null;
    const text = body?.choices?.[0]?.message?.content;
    if (typeof text !== "string") throw new AiError("bad_response", AI_ERROR_HELP.bad_response);
    const reply = text.trim();
    const needed = mustMention(event);
    if (!reply || reply.length > 1500 || (needed !== null && !mentionsAmount(reply, needed))) return fallback;
    return { text: reply, usedFallback: false };
  } catch {
    return fallback;
  }
}
