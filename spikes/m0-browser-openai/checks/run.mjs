// Milestone 0 checks. Runs the built spike page in real Chromium.
//
//   OPENAI_API_KEY=sk-... node checks/run.mjs
//
// The key is typed into the page only through page.evaluate arguments and is never printed or written.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const KEY = process.env.OPENAI_API_KEY ?? "";
const MODELS = (process.env.SPIKE_MODELS ?? "gpt-6.1-terra,gpt-6-luna").split(",");
// $ per 1M tokens (input, output), from OpenAI's pricing page.
const PRICE = { "gpt-6.1-terra": [1.0, 5.0], "gpt-6-luna": [0.1, 0.5] };
const TZ = "Asia/Kolkata";
const PORT = 4173;
const PAGE_URL = `http://localhost:${PORT}/`;

const ymd = (d) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const today = ymd(new Date());
const yesterday = ymd(new Date(Date.now() - 864e5));

const results = { checks: [], parse: {} };
const record = (name, ok, detail = "") => {
  results.checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
};

// ---- start the built page
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(PAGE_URL)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
const context = await browser.newContext({ timezoneId: TZ });
const page = await context.newPage();
const cspViolations = [];
page.on("console", (m) => /content security policy/i.test(m.text()) && cspViolations.push(m.text().slice(0, 140)));
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));
await page.goto(PAGE_URL);
await page.waitForFunction(() => window.spike);

// ---- 1. page loads under the strict CSP
record("page loads under the strict CSP", pageErrors.length === 0 && (await page.textContent("#out")) === "spike loaded");

// ---- 2. CSP lets us talk to OpenAI and blocks everything else
const probeOpenAI = await page.evaluate(() => window.spike.cspProbe("https://api.openai.com/v1/models"));
const probeOther = await page.evaluate(() => window.spike.cspProbe("https://example.com/"));
record("CSP allows api.openai.com", probeOpenAI === "allowed", probeOpenAI);
record("CSP blocks other sites (a stolen-key exfiltration route)", probeOther === "blocked", `${probeOther}; violations logged: ${cspViolations.length}`);

// ---- 3. IndexedDB: persistence, transaction rollback, survives reload
await page.evaluate(() => window.spike.db.reset());
await page.evaluate(() => window.spike.db.setWallet(100000));
await page.evaluate(() => window.spike.db.addExpense("coffee", 5000, "2026-12-28"));
const afterOk = await page.evaluate(() => window.spike.db.snapshot());
record("expense + wallet update commit together", afterOk.expenses === 1 && afterOk.balanceCents === 95000, JSON.stringify(afterOk));
await page.evaluate(() => window.spike.db.addExpense("oops", 7000, "2026-12-28", true).catch(() => "rolled back"));
const afterFail = await page.evaluate(() => window.spike.db.snapshot());
record("a failed transaction leaves nothing behind", afterFail.expenses === 1 && afterFail.balanceCents === 95000, JSON.stringify(afterFail));
await page.evaluate(() => window.spike.db.saveSettings("probe", "kept"));
await page.reload();
await page.waitForFunction(() => window.spike);
const kept = await page.evaluate(() => window.spike.db.readSettings("probe"));
const snapAfterReload = await page.evaluate(() => window.spike.db.snapshot());
record("data survives a page reload", kept === "kept" && snapAfterReload.expenses === 1, JSON.stringify(snapAfterReload));
const storage = await page.evaluate(() => window.spike.storage());
results.storage = storage;
console.log("INFO  storage", JSON.stringify(storage), "(headless Chromium; real browsers decide differently)");

// ---- 4. OpenAI from the browser (needs a key)
if (!KEY) {
  console.log("SKIP  OpenAI checks: set OPENAI_API_KEY to run them");
} else {
  const bad = await page.evaluate(() => window.spike.errorKind(() => window.spike.listModels("not-a-real-key")));
  record("invalid key is reported as invalid_key", bad === "invalid_key", bad);

  const models = await page.evaluate((k) => window.spike.listModels(k), KEY);
  record("model list loads from the browser (CORS works)", Array.isArray(models) && models.length > 0, `${models.length} models`);
  for (const m of MODELS) record(`key can use ${m}`, models.includes(m));

  const missingModel = await page.evaluate(
    (k) => window.spike.errorKind(() => window.spike.parseMessage(k, "model-that-does-not-exist", "Chips 50", "2026-12-28", "UTC")),
    KEY,
  );
  record("retired/unknown model is reported as model_not_found", missingModel === "model_not_found", missingModel);

  const cases = [
    ["Chips 50", (e) => e.intent === "log_expense" && e.amount === 50 && /chips/i.test(e.item ?? "") && e.missing.length === 0],
    ["kal auto 120", (e) => e.intent === "log_expense" && e.amount === 120 && e.date === yesterday],
    ["Salary aayi 25000", (e) => e.intent === "add_money" && e.amount === 25000],
    ["Bought coffee", (e) => e.intent === "log_expense" && e.amount === null && e.missing.includes("amount")],
    ["आज सब्जी 80", (e) => e.intent === "log_expense" && e.amount === 80 && (e.date === null || e.date === today)],
    ["Last month food ka kharcha?", (e) => e.intent === "query" && e.time_range?.type === "last_month" && /food/i.test(e.category_phrase ?? "") && e.query_type === "aggregate"],
    ["Hii", (e) => e.intent === "greeting"],
    ["What is the capital of France?", (e) => e.intent === "chitchat"],
    ["Bought gifts for Secret Santa INR 900", (e) => e.intent === "log_expense" && e.amount === 900],
    ["spent 50 rupees", (e) => e.intent === "log_expense" && e.amount === 50 && e.missing.includes("item")],
  ];

  for (const model of MODELS.filter((m) => models.includes(m))) {
    let pass = 0, ms = 0, inTok = 0, outTok = 0;
    const failures = [];
    for (const [message, ok] of cases) {
      try {
        const r = await page.evaluate(([k, mo, msg, t, tz]) => window.spike.parseMessage(k, mo, msg, t, tz), [KEY, model, message, today, TZ]);
        if (ok(r.entry)) pass++;
        else failures.push({ message, got: r.entry });
        ms += r.ms; inTok += r.promptTokens; outTok += r.completionTokens;
      } catch (e) {
        failures.push({ message, error: String(e).slice(0, 200) });
      }
    }
    const [pi, po] = PRICE[model] ?? [0, 0];
    const cost = (inTok * pi + outTok * po) / 1e6;
    results.parse[model] = { pass, total: cases.length, avgMs: Math.round(ms / cases.length), inTok, outTok, costPerMessageUSD: +(cost / cases.length).toFixed(6), failures };
    record(`structured output, ${model}: ${pass}/${cases.length} correct`, pass >= cases.length - 1,
      `avg ${Math.round(ms / cases.length)} ms, ~$${(cost / cases.length).toFixed(5)} per message (${Math.round(inTok / cases.length)} in / ${Math.round(outTok / cases.length)} out tokens)`);
    for (const f of failures) console.log("      miss:", JSON.stringify(f).slice(0, 300));
  }
}

await browser.close();
server.kill();
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify({ ...results, ranAt: new Date().toISOString() }, null, 2));
const failed = results.checks.filter((c) => !c.ok).length;
console.log(`\n${results.checks.length - failed}/${results.checks.length} checks passed`);
process.exit(failed ? 1 : 0);
