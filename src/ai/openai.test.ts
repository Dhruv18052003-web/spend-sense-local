import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, listModels, requestDefaults, type AiErrorKind } from "./openai";

/** A fresh Response every call (a body can only be read once). */
function reply(status: number, body: unknown) {
  return vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
  requestDefaults.retryDelayMs = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  requestDefaults.retryDelayMs = 500;
  requestDefaults.timeoutMs = 30_000;
});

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

  it("does not retry when trying again cannot help", async () => {
    for (const [status, body] of [[401, { error: { code: "invalid_api_key" } }], [429, { error: { code: "insufficient_quota" } }], [400, { error: {} }], [404, null]] as const) {
      const fetchMock = reply(status, body);
      vi.stubGlobal("fetch", fetchMock);
      await kindOf(listModels("k".repeat(30)));
      expect(fetchMock, `${status}`).toHaveBeenCalledTimes(1);
    }
  });

  it("retries a server error once and succeeds if the second try works", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => new Response("{}", { status: 503 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify({ data: [{ id: "gpt-x" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await listModels("k".repeat(30))).toEqual(["gpt-x"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a rate limit and a dropped connection once, then gives up", async () => {
    const limited = reply(429, { error: { code: "rate_limit_exceeded" } });
    vi.stubGlobal("fetch", limited);
    expect(await kindOf(listModels("k".repeat(30)))).toBe("rate_limit");
    expect(limited).toHaveBeenCalledTimes(2);

    const dropped = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", dropped);
    expect(await kindOf(listModels("k".repeat(30)))).toBe("network");
    expect(dropped).toHaveBeenCalledTimes(2);
  });

  it("gives up on a request that takes too long", async () => {
    requestDefaults.timeoutMs = 20;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })),
    );
    expect(await kindOf(listModels("k".repeat(30)))).toBe("timeout");
  });
});
