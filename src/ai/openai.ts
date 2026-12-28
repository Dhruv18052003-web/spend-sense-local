const BASE = "https://api.openai.com/v1";

export type AiErrorKind =
  | "invalid_key"
  | "no_credit"
  | "rate_limit"
  | "model_not_found"
  | "bad_request"
  | "network"
  | "bad_response"
  | "unknown";

/** Typed errors, so the screen can say what to do instead of showing a raw message. */
export class AiError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "AiError";
  }
}

/** What the user sees for each kind of failure. */
export const AI_ERROR_HELP: Record<AiErrorKind, string> = {
  invalid_key: "OpenAI did not accept this key. Check that you copied all of it, or create a new one.",
  no_credit: "This OpenAI account has no credit left. Add credit in your OpenAI billing page, then try again.",
  rate_limit: "OpenAI says there are too many requests right now. Wait a moment and try again.",
  model_not_found: "This key cannot use the chosen model. Pick another model in Settings.",
  bad_request: "OpenAI could not process that request.",
  network: "Could not reach OpenAI. Check your internet connection.",
  bad_response: "OpenAI sent an answer the app could not read. Try again.",
  unknown: "Something went wrong talking to OpenAI. Try again.",
};

function classify(status: number, body: unknown): AiError {
  const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
  const code = err?.code ?? "";
  if (status === 401) return new AiError("invalid_key", AI_ERROR_HELP.invalid_key, status);
  if (status === 429 && code === "insufficient_quota") return new AiError("no_credit", AI_ERROR_HELP.no_credit, status);
  if (status === 429) return new AiError("rate_limit", AI_ERROR_HELP.rate_limit, status);
  if (status === 404 || code === "model_not_found") return new AiError("model_not_found", AI_ERROR_HELP.model_not_found, status);
  if (status === 400) return new AiError("bad_request", err?.message ?? AI_ERROR_HELP.bad_request, status);
  return new AiError("unknown", AI_ERROR_HELP.unknown, status);
}

/** One request to OpenAI. The key goes only in the Authorization header, never in a URL or a log. */
export async function openaiRequest(path: string, apiKey: string, init: RequestInit = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new AiError("network", AI_ERROR_HELP.network);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw classify(res.status, body);
  return body;
}

/** Every model id this key can see. Also the cheapest way to check that a key works. */
export async function listModels(apiKey: string): Promise<string[]> {
  const body = (await openaiRequest("/models", apiKey)) as { data?: { id?: unknown }[] } | null;
  if (!body || !Array.isArray(body.data)) throw new AiError("bad_response", AI_ERROR_HELP.bad_response);
  return body.data.map((m) => m.id).filter((id): id is string => typeof id === "string").sort();
}
