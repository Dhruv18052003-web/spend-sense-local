import { WrongPassphraseError, decryptText, encryptText, MIN_PASSPHRASE_LENGTH, type EncryptedPayload } from "../security/crypto";
import type { SpendSenseDb } from "../db/schema";

export type SettingsErrorCode = "invalid_key_format" | "no_key" | "locked" | "weak_passphrase" | "already_protected" | "not_protected";

export class SettingsError extends Error {
  constructor(
    public readonly code: SettingsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SettingsError";
  }
}

type StoredKey = { mode: "plain"; key: string } | { mode: "encrypted"; payload: EncryptedPayload };

export type KeyStatus = "none" | "saved" | "protected-locked" | "protected-unlocked";

const KEY = "apiKey";
const MODEL = "model";
const LAST_BACKUP = "lastBackupAt";

/** A pasted key: no spaces or line breaks, and a sensible length. We do not insist on a prefix, since formats change. */
export function checkKeyFormat(raw: string): string {
  const key = raw.trim();
  if (key.length < 20 || key.length > 400 || /\s/.test(key)) {
    throw new SettingsError("invalid_key_format", "That does not look like a full API key. Copy it again, with nothing before or after.");
  }
  return key;
}

export function createSettings(db: SpendSenseDb, options: { kdfIterations?: number } = {}) {
  // The unlocked key (and passphrase) live only in memory. Reloading the page locks again.
  let session: { key: string; passphrase: string | null } | null = null;

  async function stored(): Promise<StoredKey | null> {
    const row = await db.settings.get(KEY);
    if (!row) return null;
    try {
      return JSON.parse(row.value) as StoredKey;
    } catch {
      return null;
    }
  }

  const put = (value: StoredKey) => db.settings.put({ key: KEY, value: JSON.stringify(value) });

  return {
    async keyStatus(): Promise<KeyStatus> {
      const s = await stored();
      if (!s) return "none";
      if (s.mode === "plain") return "saved";
      return session ? "protected-unlocked" : "protected-locked";
    },

    /** The key to use for a request, or null if there is none or it is locked. */
    async getApiKey(): Promise<string | null> {
      const s = await stored();
      if (!s) return null;
      if (s.mode === "plain") return s.key;
      return session?.key ?? null;
    },

    /** Saves a new key. If protection is on, it is re-encrypted with the passphrase from this session. */
    async saveApiKey(raw: string): Promise<void> {
      const key = checkKeyFormat(raw);
      const s = await stored();
      if (s?.mode === "encrypted") {
        if (!session?.passphrase) throw new SettingsError("locked", "Unlock your key with the passphrase first.");
        await put({ mode: "encrypted", payload: await encryptText(key, session.passphrase, options.kdfIterations) });
        session = { key, passphrase: session.passphrase };
        return;
      }
      await put({ mode: "plain", key });
    },

    async removeApiKey(): Promise<void> {
      await db.settings.delete(KEY);
      session = null;
    },

    /** Turns on passphrase protection for the saved key. */
    async enableProtection(passphrase: string): Promise<void> {
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        throw new SettingsError("weak_passphrase", `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      }
      const s = await stored();
      if (!s) throw new SettingsError("no_key", "Save an API key first.");
      if (s.mode === "encrypted") throw new SettingsError("already_protected", "The key is already protected.");
      await put({ mode: "encrypted", payload: await encryptText(s.key, passphrase, options.kdfIterations) });
      session = { key: s.key, passphrase };
    },

    /** Opens a protected key for this session. Throws WrongPassphraseError if it does not match. */
    async unlock(passphrase: string): Promise<void> {
      const s = await stored();
      if (!s) throw new SettingsError("no_key", "There is no saved key.");
      if (s.mode !== "encrypted") return;
      session = { key: await decryptText(s.payload, passphrase), passphrase };
    },

    lock(): void {
      session = null;
    },

    /** Stores the key without protection again. Needs the key to be unlocked. */
    async disableProtection(): Promise<void> {
      const s = await stored();
      if (s?.mode !== "encrypted") throw new SettingsError("not_protected", "The key is not protected.");
      if (!session) throw new SettingsError("locked", "Unlock your key first.");
      await put({ mode: "plain", key: session.key });
      session = null;
    },

    // ---- plain preferences -------------------------------------------------
    async getModel(): Promise<string | null> {
      return (await db.settings.get(MODEL))?.value ?? null;
    },
    async setModel(model: string): Promise<void> {
      await db.settings.put({ key: MODEL, value: model });
    },
    /** Small yes/no memories, such as "the user closed the install banner". */
    async isDismissed(name: string): Promise<boolean> {
      return (await db.settings.get(`dismissed:${name}`))?.value === "1";
    },
    async dismiss(name: string): Promise<void> {
      await db.settings.put({ key: `dismissed:${name}`, value: "1" });
    },
    async getLastBackupAt(): Promise<number | null> {
      const v = (await db.settings.get(LAST_BACKUP))?.value;
      return v ? Number(v) : null;
    },
    async setLastBackupAt(ms: number): Promise<void> {
      await db.settings.put({ key: LAST_BACKUP, value: String(ms) });
    },
  };
}

export type Settings = ReturnType<typeof createSettings>;
export { WrongPassphraseError };
