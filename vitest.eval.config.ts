import { defineConfig } from "vitest/config";

// Real-model checks. Costs a few cents. Run with: OPENAI_API_KEY=sk-... npm run eval
export default defineConfig({
  test: {
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    testTimeout: 15 * 60_000,
    reporters: ["verbose"],
  },
});
