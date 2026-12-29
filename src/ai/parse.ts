import { AI_ERROR_HELP, AiError, openaiRequest } from "./openai";
import { buildParsePrompt, type PromptCategory } from "./prompt";
import { parsedJsonSchema, parsedSchema, type Parsed } from "./schema";
import type { IsoDate } from "../domain/dates";

export interface ParseInput {
  message: string;
  today: IsoDate;
  timeZone: string;
  categories: readonly PromptCategory[];
}

export interface ParseResult {
  parsed: Parsed;
  ms: number;
  promptTokens: number;
  completionTokens: number;
}

/** One call that understands any message. Throws AiError; never returns unchecked data. */
export async function parseMessage(apiKey: string, model: string, input: ParseInput): Promise<ParseResult> {
  const started = performance.now();
  const body = (await openaiRequest("/chat/completions", apiKey, {
    method: "POST",
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: buildParsePrompt(input) },
        { role: "user", content: input.message },
      ],
      response_format: { type: "json_schema", json_schema: { name: "message", strict: true, schema: parsedJsonSchema } },
    }),
  })) as { choices?: { message?: { content?: unknown; refusal?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;

  const message = body?.choices?.[0]?.message;
  if (typeof message?.content !== "string") throw new AiError("bad_response", AI_ERROR_HELP.bad_response);
  let json: unknown;
  try {
    json = JSON.parse(message.content);
  } catch {
    throw new AiError("bad_response", AI_ERROR_HELP.bad_response);
  }
  const parsed = parsedSchema.safeParse(json);
  if (!parsed.success) throw new AiError("bad_response", AI_ERROR_HELP.bad_response);

  return {
    parsed: parsed.data,
    ms: Math.round(performance.now() - started),
    promptTokens: body?.usage?.prompt_tokens ?? 0,
    completionTokens: body?.usage?.completion_tokens ?? 0,
  };
}
