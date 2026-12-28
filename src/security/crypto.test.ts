import { describe, expect, it } from "vitest";
import { decryptText, encryptText, WrongPassphraseError } from "./crypto";

const FAST = 1000; // real use is 600,000; tests only need the logic

describe("passphrase encryption", () => {
  it("round-trips text", async () => {
    const payload = await encryptText("sk-secret-key-123456789", "correct horse battery", FAST);
    expect(await decryptText(payload, "correct horse battery")).toBe("sk-secret-key-123456789");
  });

  it("never stores the key in readable form", async () => {
    const payload = await encryptText("sk-secret-key-123456789", "correct horse battery", FAST);
    expect(JSON.stringify(payload)).not.toContain("sk-secret");
    expect(payload).toMatchObject({ v: 1, kdf: "PBKDF2-SHA256", iterations: FAST });
  });

  it("uses a new salt and iv every time", async () => {
    const a = await encryptText("same", "passphrase1", FAST);
    const b = await encryptText("same", "passphrase1", FAST);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });

  it("refuses a wrong passphrase", async () => {
    const payload = await encryptText("secret", "right-passphrase", FAST);
    await expect(decryptText(payload, "wrong-passphrase")).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("refuses tampered data", async () => {
    const payload = await encryptText("secret", "right-passphrase", FAST);
    const flipped = { ...payload, data: payload.data.slice(0, -4) + "AAAA" };
    await expect(decryptText(flipped, "right-passphrase")).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("handles non-English passphrases and keys", async () => {
    const payload = await encryptText("कुंजी-🔑", "पासवर्ड-12345", FAST);
    expect(await decryptText(payload, "पासवर्ड-12345")).toBe("कुंजी-🔑");
  });
});
