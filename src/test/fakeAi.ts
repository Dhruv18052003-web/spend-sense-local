import type { ReplyEvent } from "../ai/compose";
import { fallbackReply } from "../ai/compose";
import type { ParseInput } from "../ai/parse";
import type { Parsed } from "../ai/schema";
import type { AiPort } from "../services/chat";

/** A complete AI answer with everything empty unless the test says otherwise. */
export const parsed = (over: Partial<Parsed> = {}): Parsed => ({ intent: "chitchat", item: null, amount: null, date: null, category: null, query: null, missing: [], reply: null, ...over });

/** Plays the AI from a script. Replies use the real plain-English fallback so tests can read exact text. */
export class FakeAi implements AiPort {
  script: (Parsed | Error)[] = [];
  parseCalls: ParseInput[] = [];
  /** While set, parse() waits for it, so a test can look at the "thinking" state. */
  gate: Promise<void> | null = null;

  next(...items: (Parsed | Error)[]) {
    this.script.push(...items);
    return this;
  }
  async parse(input: ParseInput) {
    this.parseCalls.push(input);
    if (this.gate) await this.gate;
    const item = this.script.shift();
    if (!item) throw new Error("the test did not script a parse answer");
    if (item instanceof Error) throw item;
    return item;
  }
  async compose(_message: string, event: ReplyEvent) {
    return fallbackReply(event);
  }
}
