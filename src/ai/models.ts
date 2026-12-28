/** Models that cannot do chat, or are not the right fit for quick expense entries. */
const NOT_FOR_CHAT =
  /(embedding|whisper|tts|transcribe|audio|realtime|image|dall-e|moderation|search|instruct|codex|sora|video|live|healthcare|cyber|rosalind|law|computer-use|davinci|babbage|-pro)/;
const DATED_SNAPSHOT = /-(\d{4}-\d{2}-\d{2}|\d{8})$/;

/** From everything the key can see, the models that make sense to offer in the picker. */
export function chatModelCandidates(allIds: readonly string[]): string[] {
  return [...new Set(allIds)]
    .filter((id) => /^(gpt-|o\d)/.test(id) && !NOT_FOR_CHAT.test(id) && !DATED_SNAPSHOT.test(id))
    .sort();
}

/** Cheapest model that passed our accuracy checks comes first (see spikes/m0-browser-openai/FINDINGS.md). */
export const PREFERRED_MODELS = ["gpt-6-luna", "gpt-6.1-terra", "gpt-5.4-mini", "gpt-4.1-mini", "gpt-4o-mini"] as const;

export function pickDefaultModel(candidates: readonly string[]): string | null {
  return PREFERRED_MODELS.find((m) => candidates.includes(m)) ?? candidates[0] ?? null;
}
