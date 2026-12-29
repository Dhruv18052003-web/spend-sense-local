import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestDefaults } from "../ai/openai";
import { createAppServices } from "../app/services";
import { createChatService, createOpenAiPort, DEFAULT_MODEL } from "./chat";

const KEY = "sk-test-0123456789abcdefghij";

beforeEach(() => {
  requestDefaults.retryDelayMs = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  requestDefaults.retryDelayMs = 500;
});

/** A pretend OpenAI that answers the "read this message" call and the "write the reply" call. */
function pretendOpenAI(parseAnswer: unknown, replyText: string) {
  const calls: { model: string; hasSchema: boolean; auth: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      calls.push({ model: body.model, hasSchema: !!body.response_format, auth: (init.headers as Record<string, string>).Authorization! });
      const content = body.response_format ? JSON.stringify(parseAnswer) : replyText;
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    }),
  );
  return calls;
}

describe("the real AI port, wired to the chat service", () => {
  it("makes exactly two calls for an expense: one to read it, one to write the reply", async () => {
    const services = createAppServices({ dbName: `port-${Math.random()}`, kdfIterations: 1000 });
    await services.ledger.createProfile({ name: "D", currency: "INR", timeZone: "UTC", startingBalanceCents: 100000 });
    await services.settings.saveApiKey(KEY);
    const calls = pretendOpenAI({ intent: "log_expense", item: "chips", amount: 50, date: null, category: { id: "food_packaged_snacks", description: null }, query: null, missing: [], reply: null }, "Chips ₹50 note kar liya.");

    const chat = createChatService({ ledger: services.ledger, settings: services.settings, ai: createOpenAiPort(services.settings) });
    const r = await chat.send("Chips 50");

    expect(r).toMatchObject({ status: "ok", effect: "expense_added" });
    expect(r.status === "ok" && r.assistant.content).toBe("Chips ₹50 note kar liya.");
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.hasSchema)).toEqual([true, false]);
    expect(calls.every((c) => c.auth === `Bearer ${KEY}`)).toBe(true);
    expect(calls[0]!.model).toBe(DEFAULT_MODEL);
  });

  it("uses the model chosen in Settings", async () => {
    const services = createAppServices({ dbName: `port-${Math.random()}`, kdfIterations: 1000 });
    await services.ledger.createProfile({ name: "D", currency: "INR", timeZone: "UTC" });
    await services.settings.saveApiKey(KEY);
    await services.settings.setModel("gpt-6.1-terra");
    const calls = pretendOpenAI({ intent: "greeting", item: null, amount: null, date: null, category: null, query: null, missing: [], reply: "Hello!" }, "unused");
    await createChatService({ ledger: services.ledger, settings: services.settings, ai: createOpenAiPort(services.settings) }).send("hi");
    expect(calls).toHaveLength(1); // a greeting needs no second call
    expect(calls[0]!.model).toBe("gpt-6.1-terra");
  });

  it("keeps the expense and uses the plain reply if the reply writer is wrong about the amount", async () => {
    const services = createAppServices({ dbName: `port-${Math.random()}`, kdfIterations: 1000 });
    await services.ledger.createProfile({ name: "D", currency: "INR", timeZone: "UTC", startingBalanceCents: 100000 });
    await services.settings.saveApiKey(KEY);
    pretendOpenAI({ intent: "log_expense", item: "chips", amount: 50, date: null, category: null, query: null, missing: [], reply: null }, "Noted: chips ₹500.");
    const chat = createChatService({ ledger: services.ledger, settings: services.settings, ai: createOpenAiPort(services.settings) });
    const r = await chat.send("Chips 50");
    expect(r.status === "ok" && r.assistant.content).toBe("Noted: chips INR 50.00. Balance: INR 950.00.");
  });
});
