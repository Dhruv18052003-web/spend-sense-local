/**
 * Optional passphrase protection for the API key, using the browser's Web Crypto:
 * PBKDF2 (SHA-256) turns the passphrase into a key, AES-GCM encrypts. Nothing here is sent anywhere.
 *
 * This protects the key while the app is closed or someone casually looks at the stored data.
 * It cannot protect against malicious code running inside the page while the key is unlocked.
 */
export const DEFAULT_KDF_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 8;

export interface EncryptedPayload {
  v: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super("That passphrase is not correct.");
    this.name = "WrongPassphraseError";
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptText(plain: string, passphrase: string, iterations = DEFAULT_KDF_ITERATIONS): Promise<EncryptedPayload> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveKey(passphrase, salt, iterations);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  return { v: 1, kdf: "PBKDF2-SHA256", iterations, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data) };
}

export async function decryptText(payload: EncryptedPayload, passphrase: string): Promise<string> {
  try {
    const key = await deriveKey(passphrase, fromBase64(payload.salt), payload.iterations);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(payload.iv) }, key, fromBase64(payload.data));
    return dec.decode(plain);
  } catch {
    // AES-GCM refuses to decrypt with the wrong key, which is how a wrong passphrase shows up.
    throw new WrongPassphraseError();
  }
}
