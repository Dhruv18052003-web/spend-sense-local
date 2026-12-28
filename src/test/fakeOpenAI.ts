import { vi } from "vitest";

export const GOOD_KEY = "sk-test-good-0123456789abcdef";
export const OTHER_GOOD_KEY = "sk-test-other-0123456789abcdef";
export const MODELS = ["gpt-4o", "gpt-4o-mini", "gpt-6-luna", "gpt-6.1-terra", "text-embedding-3-small", "whisper-1"];

/** A pretend api.openai.com: accepts the two good keys and says 401 to anything else. */
export function stubOpenAI() {
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? "";
    if (![GOOD_KEY, OTHER_GOOD_KEY].some((k) => auth === `Bearer ${k}`)) {
      return new Response(JSON.stringify({ error: { code: "invalid_api_key", message: "nope" } }), { status: 401 });
    }
    if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: MODELS.map((id) => ({ id })) }), { status: 200 });
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
