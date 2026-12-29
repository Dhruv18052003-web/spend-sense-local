import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amountValue, composeReply, fallbackReply, mentionsAmount, type ReplyEvent } from "./compose";
import { requestDefaults } from "./openai";

const logEvent: ReplyEvent = { event: "log_expense", item: "chips", amount_text: "INR 50.00", date: "2026-12-28", category: "food_packaged_snacks", balance_text: "INR 4950.00" };

function aiSays(content: unknown) {
  const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  requestDefaults.retryDelayMs = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  requestDefaults.retryDelayMs = 500;
});

describe("amount checks", () => {
  it("reads the number out of formatted money", () => {
    expect(amountValue("INR 50.00")).toBe(50);
    expect(amountValue("INR 1,250.50")).toBe(1250.5);
    expect(amountValue("-INR 2.50")).toBe(2.5); // sign is a separate matter, the digits must match
    expect(amountValue("none")).toBeNull();
  });

  it("accepts the number written any sensible way", () => {
    for (const reply of ["Noted: chips ₹50.", "chips 50.00 note kar liya", "chips ke 50 rupaye", "चिप्स ₹५० नोट कर लिया"]) {
      expect(mentionsAmount(reply, "INR 50.00"), reply).toBe(true);
    }
    expect(mentionsAmount("Spent INR 1,250.50 on food", "INR 1250.50")).toBe(true);
  });

  it("rejects a reply with a different or missing number", () => {
    for (const reply of ["Noted: chips ₹500.", "Noted: chips ₹5.", "Noted: chips.", "chips 150"]) {
      expect(mentionsAmount(reply, "INR 50.00"), reply).toBe(false);
    }
  });
});

describe("fallback replies", () => {
  it("are plain, correct and complete", () => {
    expect(fallbackReply(logEvent)).toBe("Noted: chips INR 50.00. Balance: INR 4950.00.");
    expect(fallbackReply({ event: "add_money", amount_text: "INR 500.00", balance_text: "INR 5500.00" })).toBe("Added INR 500.00. Balance: INR 5500.00.");
    expect(fallbackReply({ event: "query_balance", balance_text: "INR 10.00" })).toBe("Your balance is INR 10.00.");
    expect(fallbackReply({ event: "query_total", total_text: "INR 90.00", count: 2, period: "today", category_phrase: "food", top_categories: [] })).toBe("You spent INR 90.00 on food today (2 entries).");
    expect(fallbackReply({ event: "query_total", total_text: "INR 0.00", count: 0, period: "today", category_phrase: null, top_categories: [] })).toBe("No expenses found for today.");
    expect(fallbackReply({ event: "query_boolean", spent: false, total_text: "INR 0.00", count: 0, period: "today", category_phrase: "gas" })).toBe("No. Nothing on gas today.");
    const list = fallbackReply({ event: "query_list", total_text: "INR 90.00", count: 3, shown: 2, period: "yesterday", category_phrase: null, items: [{ item: "tea", amount_text: "INR 40.00", date: "2026-12-27" }, { item: "bus", amount_text: "INR 50.00", date: "2026-12-27" }] });
    expect(list).toContain("tea - INR 40.00 - 2026-12-27");
    expect(list).toContain("...and 1 more.");
  });
});

describe("composeReply", () => {
  it("uses the AI's words when they contain the right amount", async () => {
    const fetchMock = aiSays("Noted: chips for ₹50. Balance is now ₹4950.");
    const r = await composeReply("key", "gpt-6-luna", "Chips 50", logEvent);
    expect(r).toEqual({ text: "Noted: chips for ₹50. Balance is now ₹4950.", usedFallback: false });
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(sent.messages[0].content).toContain("SAME language");
    expect(JSON.parse(sent.messages[1].content)).toEqual({ user_message: "Chips 50", event: logEvent });
  });

  it("falls back when the AI states a different amount", async () => {
    aiSays("Noted: chips for ₹500.");
    expect(await composeReply("key", "m", "Chips 50", logEvent)).toEqual({ text: "Noted: chips INR 50.00. Balance: INR 4950.00.", usedFallback: true });
  });

  it("falls back on empty, huge or odd answers and on failures, and never throws", async () => {
    for (const content of ["", "   ", "x".repeat(2000), null, 42]) {
      aiSays(content);
      expect((await composeReply("key", "m", "Chips 50", logEvent)).usedFallback, String(content)).toBe(true);
    }
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect((await composeReply("key", "m", "Chips 50", logEvent)).usedFallback).toBe(true);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("{}", { status: 401 })));
    expect((await composeReply("key", "m", "Chips 50", logEvent)).usedFallback).toBe(true);
  });

  it("does not call the AI at all without a key", async () => {
    const fetchMock = aiSays("never used");
    expect((await composeReply(null, "m", "Chips 50", logEvent)).usedFallback).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not demand an amount when there is none to show", async () => {
    aiSays("Kuch nahi mila is period mein.");
    const r = await composeReply("key", "m", "gym kharcha", { event: "query_total", total_text: "INR 0.00", count: 0, period: "this month", category_phrase: "gym", top_categories: [] });
    expect(r.usedFallback).toBe(false);
  });
});
