import type { Parsed } from "../src/ai/schema";
import type { Expectation } from "./types";

/** Returns what is wrong with an answer, or an empty list if it is right. */
export function check(parsed: Parsed, expect: Expectation, today: string, categoryIds: readonly string[]): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, text: string) => ok || problems.push(text);

  const wantedIntents = Array.isArray(expect.intent) ? expect.intent : [expect.intent];
  need(wantedIntents.includes(parsed.intent), `intent ${parsed.intent}, wanted ${wantedIntents.join("/")}`);

  if (expect.item !== undefined) {
    if (expect.item === null) need(parsed.item === null, `item ${JSON.stringify(parsed.item)}, wanted none`);
    else need(!!parsed.item && expect.item.some((w) => parsed.item!.toLowerCase().includes(w.toLowerCase())), `item ${JSON.stringify(parsed.item)}, wanted one of ${expect.item.join("/")}`);
  }
  if (expect.amount !== undefined) need(parsed.amount === expect.amount, `amount ${parsed.amount}, wanted ${expect.amount}`);
  if (expect.date !== undefined) {
    const ok = expect.date === "today-or-null" ? parsed.date === null || parsed.date === today : parsed.date === expect.date;
    need(ok, `date ${parsed.date}, wanted ${expect.date}`);
  }
  if (expect.missing !== undefined) need(JSON.stringify([...parsed.missing].sort()) === JSON.stringify([...expect.missing].sort()), `missing ${JSON.stringify(parsed.missing)}, wanted ${JSON.stringify(expect.missing)}`);

  if (expect.category !== undefined) {
    const id = parsed.category?.id ?? null;
    const isNewValid = !!id && !categoryIds.includes(id) && /^[a-z][a-z0-9_]{1,99}$/.test(id);
    if (expect.category === "new") need(isNewValid, `category ${id}, wanted a new snake_case id`);
    else need(!!id && (expect.category.includes(id) || (expect.category.includes("NEW") && isNewValid)), `category ${id}, wanted one of ${expect.category.join("/")}`);
  }

  if (expect.query !== undefined) {
    const q = parsed.query;
    if (!q) problems.push("no query returned");
    else {
      need(q.type === expect.query.type, `query type ${q.type}, wanted ${expect.query.type}`);
      if (expect.query.range !== undefined) {
        if (expect.query.range === null) need(q.time_range === null, `time_range ${JSON.stringify(q.time_range)}, wanted none`);
        else {
          need(q.time_range?.type === expect.query.range.type, `range ${q.time_range?.type}, wanted ${expect.query.range.type}`);
          if (expect.query.range.value !== undefined) need(q.time_range?.value === expect.query.range.value, `range value ${q.time_range?.value}, wanted ${expect.query.range.value}`);
        }
      }
      if (expect.query.ids !== undefined) {
        const got = [...q.category_ids].sort().join(",");
        const want = [...expect.query.ids].sort().join(",");
        need(got === want, `category_ids [${got}], wanted [${want}]`);
      }
    }
  }
  if (expect.reply !== undefined) need(expect.reply ? !!parsed.reply?.trim() : parsed.reply === null, `reply ${parsed.reply === null ? "null" : "present"}, wanted ${expect.reply ? "present" : "null"}`);
  return problems;
}
