import { describe, expect, it } from "vitest";
import { chatModelCandidates, pickDefaultModel } from "./models";

// A slice of what a real key returned during the spike.
const REAL = [
  "gpt-4.1", "gpt-4.1-2025-04-14", "gpt-4.1-mini", "gpt-4.1-mini-2025-04-14", "gpt-4o", "gpt-4o-2024-08-06", "gpt-4o-mini",
  "gpt-5.2", "gpt-5.2-pro", "gpt-5.2-pro-2025-12-11", "gpt-5.4-mini", "gpt-5.4-mini-2026-03-17", "gpt-6-luna", "gpt-6.1-terra",
  "gpt-6.1-terra-healthcare", "gpt-6.2-astra-healthcare", "gpt-live-1", "gpt-image-1", "text-embedding-3-small", "whisper-1",
  "tts-1", "omni-moderation-latest", "dall-e-3", "gpt-4o-realtime-preview", "gpt-4o-transcribe", "o3-mini", "babbage-002",
];

describe("chatModelCandidates", () => {
  const out = chatModelCandidates(REAL);

  it("keeps the models that make sense for chat", () => {
    expect(out).toEqual(expect.arrayContaining(["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini", "gpt-5.4-mini", "gpt-6-luna", "gpt-6.1-terra", "o3-mini"]));
  });

  it("drops audio, image, embedding, specialist and dated duplicate models", () => {
    for (const id of ["text-embedding-3-small", "whisper-1", "tts-1", "dall-e-3", "gpt-image-1", "gpt-live-1", "gpt-4o-realtime-preview",
      "gpt-4o-transcribe", "omni-moderation-latest", "gpt-6.1-terra-healthcare", "gpt-5.2-pro", "gpt-4.1-2025-04-14", "gpt-5.4-mini-2026-03-17", "babbage-002"]) {
      expect(out, id).not.toContain(id);
    }
  });

  it("removes duplicates and sorts", () => {
    expect(chatModelCandidates(["gpt-b", "gpt-a", "gpt-a"])).toEqual(["gpt-a", "gpt-b"]);
  });
});

describe("pickDefaultModel", () => {
  it("prefers the cheapest model that passed the accuracy checks", () => {
    expect(pickDefaultModel(["gpt-4o", "gpt-6.1-terra", "gpt-6-luna"])).toBe("gpt-6-luna");
    expect(pickDefaultModel(["gpt-4o", "gpt-6.1-terra"])).toBe("gpt-6.1-terra");
  });
  it("falls back to the first available, or null", () => {
    expect(pickDefaultModel(["gpt-x", "gpt-y"])).toBe("gpt-x");
    expect(pickDefaultModel([])).toBeNull();
  });
});
