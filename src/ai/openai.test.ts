import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError, listModels, type AiErrorKind } from "./openai";

function reply(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

afterEach(() => vi.unstubAllGlobals());

async function kindOf(promise: Promise<unknown>): Promise<AiErrorKind | "no error"> {
  return promise.then(
    () => "no error" as const,
    (e: unknown) => (e instanceof AiError ? e.kind : ("unknown" as const)),
  );
}

describe("listModels", () => {
  it("returns sorted model ids and sends the key only in the Authorization header", async () => {
    const fetchMock = reply(200, { data: [{ id: "b-model" }, { id: "a-model" }, { id: 7 }, {}] });
    vi.stubGlobal("fetch", fetchMock);
    expect(await listModels("sk-test-key-0000000000")).toEqual(["a-model", "b-model"]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/models");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test-key-0000000000");
    expect(url).not.toContain("sk-test");
  });

  it("explains each kind of failure", async () => {
    const cases: [number, unknown, AiErrorKind][] = [
      [401, { error: { code: "invalid_api_key" } }, "invalid_key"],
      [429, { error: { code: "insufficient_quota" } }, "no_credit"],
      [429, { error: { code: "rate_limit_exceeded" } }, "rate_limit"],
      [404, { error: { code: "model_not_found" } }, "model_not_found"],
      [400, { error: { message: "bad" } }, "bad_request"],
      [500, null, "unknown"],
    ];
    for (const [status, body, kind] of cases) {
      vi.stubGlobal("fetch", reply(status, body));
      expect(await kindOf(listModels("k".repeat(30))), `${status}`).toBe(kind);
    }
  });

  it("reports a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await kindOf(listModels("k".repeat(30)))).toBe("network");
  });

  it("reports an unreadable answer", async () => {
    vi.stubGlobal("fetch", reply(200, { nope: true }));
    expect(await kindOf(listModels("k".repeat(30)))).toBe("bad_response");
  });
});
