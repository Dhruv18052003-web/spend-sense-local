import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMessage } from "../src/ai/parse";
import { SEED_CATEGORIES } from "../src/domain/categories";
import { requestDefaults } from "../src/ai/openai";
import { check } from "./check";
import { SMOKE } from "./cases";
import { CASES } from "./dataset";
import { HOLDOUT } from "./holdout";
import type { EvalCase } from "./types";

const KEY = process.env.OPENAI_API_KEY ?? "";
const MODELS = (process.env.EVAL_MODELS ?? "gpt-6-luna,gpt-6.1-terra").split(",");
const SET = process.env.EVAL_SET === "smoke" ? SMOKE : process.env.EVAL_SET === "holdout" ? HOLDOUT : CASES;
const MIN = Number(process.env.EVAL_MIN_PASS ?? "0"); // fail the run below this share (0 = just report)
const TODAY = "2026-12-28"; // a Monday
const ZONE = "Asia/Kolkata";
const PRICE: Record<string, [number, number]> = { "gpt-6-luna": [0.1, 0.5], "gpt-6.1-terra": [1, 5] }; // $ per 1M tokens
const categoryIds = SEED_CATEGORIES.map((c) => c.id);

requestDefaults.retryDelayMs = 1000;

async function runAll(model: string, cases: EvalCase[]) {
  const results: { c: EvalCase; problems: string[]; error?: string; ms: number; inTok: number; outTok: number; reply: string | null }[] = [];
  const queue = [...cases];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        try {
          const r = await parseMessage(KEY, model, { message: c.message, today: TODAY, timeZone: ZONE, categories: SEED_CATEGORIES });
          results.push({ c, problems: check(r.parsed, c.expect, TODAY, categoryIds), ms: r.ms, inTok: r.promptTokens, outTok: r.completionTokens, reply: r.parsed.reply });
        } catch (e) {
          results.push({ c, problems: ["call failed"], error: String(e), ms: 0, inTok: 0, outTok: 0, reply: null });
        }
      }
    }),
  );
  return results.sort((a, b) => cases.indexOf(a.c) - cases.indexOf(b.c));
}

describe.skipIf(!KEY)("parse accuracy against the real model", () => {
  for (const model of MODELS) {
    it(model, async () => {
      const results = await runAll(model, SET);
      const passed = results.filter((r) => r.problems.length === 0).length;
      const inTok = results.reduce((s, r) => s + r.inTok, 0);
      const outTok = results.reduce((s, r) => s + r.outTok, 0);
      const [pi, po] = PRICE[model] ?? [0, 0];
      const groups = new Map<string, [number, number]>();
      for (const r of results) {
        const g = groups.get(r.c.group) ?? [0, 0];
        g[1]++;
        if (r.problems.length === 0) g[0]++;
        groups.set(r.c.group, g);
      }

      console.log(`\n=== ${model}: ${passed}/${results.length} correct (${Math.round((passed / results.length) * 100)}%)`);
      console.log(`    avg ${Math.round(results.reduce((s, r) => s + r.ms, 0) / results.length)} ms, ~$${(((inTok * pi + outTok * po) / 1e6) / results.length).toFixed(5)} per message (${Math.round(inTok / results.length)} in / ${Math.round(outTok / results.length)} out tokens)`);
      console.log("    by group: " + [...groups].map(([g, [p, t]]) => `${g} ${p}/${t}`).join(", "));
      for (const r of results.filter((x) => x.problems.length)) console.log(`    MISS [${r.c.id}] ${JSON.stringify(r.c.message)}: ${r.problems.join("; ")}${r.error ? " " + r.error.slice(0, 160) : ""}`);

      writeFileSync(new URL(`./results/${process.env.EVAL_SET ?? "main"}-${model}.json`, import.meta.url), JSON.stringify({ model, ranAt: new Date().toISOString(), today: TODAY, passed, total: results.length, groups: Object.fromEntries(groups), misses: results.filter((r) => r.problems.length).map((r) => ({ id: r.c.id, message: r.c.message, problems: r.problems })) }, null, 2));
      expect(passed / results.length).toBeGreaterThanOrEqual(MIN);
    });
  }
});
