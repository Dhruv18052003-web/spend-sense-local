import { entryJsonSchema, entrySchema, SYSTEM_PROMPT, type Entry } from "./schema";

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

/** Friendly, typed errors so the UI can tell the user what to do. */
export class AiError extends Error {
  constructor(
    public kind: AiErrorKind,
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

function classify(status: number, body: any): AiError {
  const code: string = body?.error?.code ?? "";
  const msg: string = body?.error?.message ?? `HTTP ${status}`;
  if (status === 401) return new AiError("invalid_key", "The API key was not accepted.", status);
  if (status === 429 && code === "insufficient_quota")
    return new AiError("no_credit", "The account has no credit left.", status);
  if (status === 429) return new AiError("rate_limit", "Too many requests. Try again shortly.", status);
  if (status === 404 || code === "model_not_found")
    return new AiError("model_not_found", "That model is not available for this key.", status);
  if (status === 400) return new AiError("bad_request", msg, status);
  return new AiError("unknown", msg, status);
}

async function call(path: string, apiKey: string, init: RequestInit = {}): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new AiError("network", "Could not reach OpenAI. Check your connection.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw classify(res.status, body);
  return body;
}

export async function listModels(apiKey: string): Promise<string[]> {
  const body = await call("/models", apiKey);
  return (body.data as { id: string }[]).map((m) => m.id).sort();
}

export interface ParseResult {
  entry: Entry;
  ms: number;
  promptTokens: number;
  completionTokens: number;
}

export async function parseMessage(
  apiKey: string,
  model: string,
  message: string,
  today: string,
  timeZone: string,
): Promise<ParseResult> {
  const started = performance.now();
  const body = await call("/chat/completions", apiKey, {
    method: "POST",
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT(today, timeZone) },
        { role: "user", content: message },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "entry", strict: true, schema: entryJsonSchema },
      },
    }),
  });
  const content = body?.choices?.[0]?.message?.content;
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new AiError("bad_response", "The AI reply was not valid JSON.");
  }
  const parsed = entrySchema.safeParse(json);
  if (!parsed.success) throw new AiError("bad_response", "The AI reply had the wrong shape.");
  return {
    entry: parsed.data,
    ms: Math.round(performance.now() - started),
    promptTokens: body.usage?.prompt_tokens ?? 0,
    completionTokens: body.usage?.completion_tokens ?? 0,
  };
}
