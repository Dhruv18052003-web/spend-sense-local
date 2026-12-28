import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type SpendSenseDb } from "../db/schema";
import { WrongPassphraseError } from "../security/crypto";
import { createSettings, SettingsError, type Settings, type SettingsErrorCode } from "./settings";

const KEY = "sk-test-0123456789abcdefghij";
let n = 0;
let db: SpendSenseDb;
let settings: Settings;

beforeEach(() => {
  db = createDb(`settings-${++n}-${Math.random()}`);
  settings = createSettings(db, { kdfIterations: 1000 });
});

async function code(promise: Promise<unknown>): Promise<SettingsErrorCode | "no error"> {
  return promise.then(
    () => "no error" as const,
    (e: unknown) => (e instanceof SettingsError ? e.code : ("no error" as const)),
  );
}

describe("api key", () => {
  it("starts empty", async () => {
    expect(await settings.keyStatus()).toBe("none");
    expect(await settings.getApiKey()).toBeNull();
  });

  it("saves and returns a trimmed key", async () => {
    await settings.saveApiKey(`  ${KEY}\n`);
    expect(await settings.keyStatus()).toBe("saved");
    expect(await settings.getApiKey()).toBe(KEY);
  });

  it("rejects things that are clearly not a pasted key", async () => {
    for (const bad of ["", "short", `${KEY} extra words`, `${KEY}\n${KEY}`, "x".repeat(401)]) {
      expect(await code(settings.saveApiKey(bad)), JSON.stringify(bad.slice(0, 20))).toBe("invalid_key_format");
    }
    expect(await settings.keyStatus()).toBe("none");
  });

  it("replacing a key overwrites the old one", async () => {
    await settings.saveApiKey(KEY);
    await settings.saveApiKey("sk-new-0123456789abcdefghijk");
    expect(await settings.getApiKey()).toBe("sk-new-0123456789abcdefghijk");
  });

  it("removes the key", async () => {
    await settings.saveApiKey(KEY);
    await settings.removeApiKey();
    expect(await settings.keyStatus()).toBe("none");
    expect(await db.settings.get("apiKey")).toBeUndefined();
  });
});

describe("passphrase protection", () => {
  it("encrypts the stored key and keeps it usable this session", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    expect(await settings.keyStatus()).toBe("protected-unlocked");
    expect(await settings.getApiKey()).toBe(KEY);
    expect((await db.settings.get("apiKey"))?.value).not.toContain(KEY);
  });

  it("is locked after a reload and unlocks only with the right passphrase", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");

    const afterReload = createSettings(db, { kdfIterations: 1000 }); // new memory, same database
    expect(await afterReload.keyStatus()).toBe("protected-locked");
    expect(await afterReload.getApiKey()).toBeNull();
    await expect(afterReload.unlock("not the passphrase")).rejects.toBeInstanceOf(WrongPassphraseError);
    expect(await afterReload.getApiKey()).toBeNull();
    await afterReload.unlock("a good passphrase");
    expect(await afterReload.getApiKey()).toBe(KEY);
  });

  it("can be locked again by hand", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    settings.lock();
    expect(await settings.keyStatus()).toBe("protected-locked");
    expect(await settings.getApiKey()).toBeNull();
  });

  it("re-encrypts a replacement key with the same passphrase", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    await settings.saveApiKey("sk-new-0123456789abcdefghijk");
    const afterReload = createSettings(db, { kdfIterations: 1000 });
    await afterReload.unlock("a good passphrase");
    expect(await afterReload.getApiKey()).toBe("sk-new-0123456789abcdefghijk");
  });

  it("will not replace a locked key", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    settings.lock();
    expect(await code(settings.saveApiKey("sk-new-0123456789abcdefghijk"))).toBe("locked");
  });

  it("can be switched off while unlocked", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    await settings.disableProtection();
    expect(await settings.keyStatus()).toBe("saved");
    expect(await settings.getApiKey()).toBe(KEY);
  });

  it("checks its preconditions", async () => {
    expect(await code(settings.enableProtection("a good passphrase"))).toBe("no_key");
    await settings.saveApiKey(KEY);
    expect(await code(settings.enableProtection("short"))).toBe("weak_passphrase");
    expect(await code(settings.disableProtection())).toBe("not_protected");
    await settings.enableProtection("a good passphrase");
    expect(await code(settings.enableProtection("another passphrase"))).toBe("already_protected");
    settings.lock();
    expect(await code(settings.disableProtection())).toBe("locked");
  });

  it("removing the key also removes the protection", async () => {
    await settings.saveApiKey(KEY);
    await settings.enableProtection("a good passphrase");
    await settings.removeApiKey();
    expect(await settings.keyStatus()).toBe("none");
    await settings.saveApiKey(KEY);
    expect(await settings.keyStatus()).toBe("saved");
  });
});

describe("preferences", () => {
  it("stores the model and last backup time", async () => {
    expect(await settings.getModel()).toBeNull();
    await settings.setModel("gpt-6-luna");
    expect(await settings.getModel()).toBe("gpt-6-luna");
    expect(await settings.getLastBackupAt()).toBeNull();
    await settings.setLastBackupAt(1_700_000_000_000);
    expect(await settings.getLastBackupAt()).toBe(1_700_000_000_000);
  });
});
