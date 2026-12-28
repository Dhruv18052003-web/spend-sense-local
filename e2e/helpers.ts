import { expect, type Page } from "@playwright/test";

export const KEY = "sk-test-good-0123456789abcdef";
export const MODELS = ["gpt-4o", "gpt-4o-mini", "gpt-6-luna", "gpt-6.1-terra", "text-embedding-3-small"];
export const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS" };

/** A pretend api.openai.com, so the tests never spend money. Answers the browser's preflight too. */
export async function mockOpenAI(page: Page) {
  await page.route("https://api.openai.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (req.headers()["authorization"] !== `Bearer ${KEY}`) {
      return route.fulfill({ status: 401, headers: CORS, contentType: "application/json", body: JSON.stringify({ error: { code: "invalid_api_key" } }) });
    }
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ data: MODELS.map((id) => ({ id })) }) });
  });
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

