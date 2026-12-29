import { expect, type Page } from "@playwright/test";

export const KEY = "sk-test-good-0123456789abcdef";
export const MODELS = ["gpt-4o", "gpt-4o-mini", "gpt-6-luna", "gpt-6.1-terra", "text-embedding-3-small"];
export const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS" };

/** What the pretend model "understands". Anything else is treated as small talk. */
const none = { item: null, amount: null, date: null, category: null, query: null, missing: [], reply: null };
export const PARSE_ANSWERS: Record<string, object> = {
  "Biscuits 35": { ...none, intent: "log_expense", item: "biscuits", amount: 35, category: { id: "food_packaged_snacks", description: null } },
  "kal auto 120": { ...none, intent: "log_expense", item: "auto", amount: 120, date: "YESTERDAY", category: { id: "transport_auto", description: null } },
  "Bought coffee": { ...none, intent: "log_expense", item: "coffee", missing: ["amount"], category: { id: "food_meals", description: null }, reply: "How much did the coffee cost?" },
  "Salary aayi 25000": { ...none, intent: "add_money", item: "salary", amount: 25000 },
  "mera balance kitna hai?": { ...none, intent: "query", query: { type: "balance", time_range: null, category_phrase: null, category_ids: [] } },
  "food ka kharcha aaj": { ...none, intent: "query", query: { type: "aggregate", time_range: { type: "today", value: null }, category_phrase: "food", category_ids: ["food_packaged_snacks", "food_meals"] } },
  Hii: { ...none, intent: "greeting", reply: "Hi! I can log your spending, add money and answer questions." },
};

function replyFor(event: Record<string, unknown>): string {
  const e = event as Record<string, string | number | boolean>;
  switch (e.event) {
    case "log_expense":
      return `Noted: ${e.item} ${e.amount_text}. Balance: ${e.balance_text}.`;
    case "add_money":
      return `Added ${e.amount_text}. Balance: ${e.balance_text}.`;
    case "query_balance":
      return `Your balance is ${e.balance_text}.`;
    case "query_total":
      return `You spent ${e.total_text} ${e.period}.`;
    default:
      return "Done.";
  }
}

/**
 * A pretend api.openai.com, so the tests never spend money. Answers the browser's preflight too,
 * lists models, reads messages from PARSE_ANSWERS and writes plain replies. `calls` counts what reached "OpenAI".
 */
export async function mockOpenAI(page: Page, options: { failChat?: boolean } = {}) {
  const calls = { models: 0, parse: 0, compose: 0 };
  await page.route("https://api.openai.com/**", async (route) => {
    const req = route.request();
    const json = (status: number, body: unknown) => route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (req.headers()["authorization"] !== `Bearer ${KEY}`) return json(401, { error: { code: "invalid_api_key" } });

    if (req.url().endsWith("/models")) {
      calls.models++;
      return json(200, { data: MODELS.map((id) => ({ id })) });
    }
    if (options.failChat) return json(503, { error: { message: "unavailable" } });

    const body = JSON.parse(req.postData() ?? "{}") as { messages: { content: string }[]; response_format?: unknown };
    if (body.response_format) {
      calls.parse++;
      const text = body.messages[1]!.content;
      const known = PARSE_ANSWERS[text] as { date?: string } | undefined;
      const answer = known ?? { ...none, intent: "chitchat", reply: "I can help with spending." };
      if (known?.date === "YESTERDAY") {
        const y = new Date(Date.now() - 864e5).toLocaleDateString("en-CA");
        return json(200, { choices: [{ message: { content: JSON.stringify({ ...answer, date: y }) } }] });
      }
      return json(200, { choices: [{ message: { content: JSON.stringify(answer) } }] });
    }
    calls.compose++;
    const { event } = JSON.parse(body.messages[1]!.content) as { event: Record<string, unknown> };
    return json(200, { choices: [{ message: { content: replyFor(event) } }] });
  });
  return calls;
}

export function watch(page: Page) {
  const problems: string[] = [];
  const origins = new Set<string>();
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => origins.add(new URL(r.url()).origin));
  return { problems, origins };
}

export async function completeSetup(page: Page, opts: { name?: string; amount?: string; key?: string | null } = {}) {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Set up Spend Sense" })).toBeVisible();
  await page.getByLabel("Your name").fill(opts.name ?? "Dhruv");
  await page.getByLabel("Amount to track").fill(opts.amount ?? "5000");
  await page.getByLabel("Currency").selectOption("INR");
  await page.getByRole("button", { name: "Next" }).click();
  if (opts.key === null) {
    await page.getByRole("button", { name: "Skip for now" }).click();
  } else {
    await page.getByLabel("OpenAI API key").fill(opts.key ?? KEY);
    await page.getByRole("button", { name: "Test key" }).click();
    await expect(page.getByText(/The key works/)).toBeVisible();
    await page.getByRole("button", { name: "Save and finish" }).click();
  }
  await expect(page.getByRole("heading", { name: `Welcome, ${opts.name ?? "Dhruv"}` })).toBeVisible();
}

