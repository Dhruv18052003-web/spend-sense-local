import { useState } from "react";
import { useServices } from "../../app/services";
import { WrongPassphraseError, MIN_PASSPHRASE_LENGTH } from "../../security/crypto";
import { SettingsError, type KeyStatus } from "../../services/settings";
import { useLive } from "../../lib/useLive";
import ApiKeyForm, { type TestedKey } from "../ApiKeyForm";
import KeyGuide from "../KeyGuide";
import { Button, Field, inputClass, Notice, Section } from "../ui";

const STATUS_TEXT: Record<KeyStatus, string> = {
  none: "No key saved. Chat is off until you add one.",
  saved: "A key is saved on this device.",
  "protected-locked": "Your key is protected with a passphrase and is locked.",
  "protected-unlocked": "Your key is protected with a passphrase and unlocked for this session.",
};

export default function KeySection({ onChanged }: { onChanged?: () => void }) {
  const { settings } = useServices();
  const [tick, setTick] = useState(0);
  const status = useLive(() => settings.keyStatus(), [settings, tick]).value;
  const [tested, setTested] = useState<TestedKey | null>(null);
  const [formKey, setFormKey] = useState(0); // remounts the key form after saving
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");

  const refresh = () => {
    setTick((t) => t + 1);
    onChanged?.();
  };
  const fail = (e: unknown) =>
    setMessage({
      kind: "error",
      text: e instanceof WrongPassphraseError || e instanceof SettingsError ? e.message : "Something went wrong. Try again.",
    });

  async function saveKey() {
    if (!tested) return;
    try {
      await settings.saveApiKey(tested.key);
      if (!(await settings.getModel()) && tested.defaultModel) await settings.setModel(tested.defaultModel);
      setTested(null);
      setFormKey((k) => k + 1);
      setMessage({ kind: "success", text: "Key saved." });
      refresh();
    } catch (e) {
      fail(e);
    }
  }

  async function removeKey() {
    await settings.removeApiKey();
    setConfirmRemove(false);
    setMessage({ kind: "success", text: "Key removed from this device." });
    refresh();
  }

  async function protect() {
    if (pass !== pass2) return setMessage({ kind: "error", text: "The two passphrases do not match." });
    try {
      await settings.enableProtection(pass);
      setPass("");
      setPass2("");
      setMessage({ kind: "success", text: "Protected. You will be asked for the passphrase each time you open the app." });
      refresh();
    } catch (e) {
      fail(e);
    }
  }

  async function unlock() {
    try {
      await settings.unlock(pass);
      setPass("");
      setMessage({ kind: "success", text: "Unlocked for this session." });
      refresh();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <Section title="OpenAI key">
      <p role="status" className="text-sm text-slate-100">
        {status ? STATUS_TEXT[status] : "Checking..."}
      </p>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}

      {status === "protected-locked" ? (
        <div className="space-y-3">
          <Field label="Passphrase" htmlFor="unlock-pass">
            <input id="unlock-pass" type="password" value={pass} onChange={(e) => setPass(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>
          <Button onClick={unlock} disabled={!pass}>
            Unlock
          </Button>
        </div>
      ) : (
        <>
          <details className="rounded-xl border border-slate-500 p-3" open={status === "none"}>
            <summary className="cursor-pointer text-sm font-medium text-slate-100">{status === "none" ? "Add a key" : "Replace the key"}</summary>
            <div className="mt-3 space-y-3">
              <KeyGuide />
              <ApiKeyForm key={formKey} id="settings-key" onTested={setTested} onReset={() => setTested(null)} />
              <Button onClick={saveKey} disabled={!tested}>
                Save key
              </Button>
            </div>
          </details>

          {status && status !== "none" && (
            <div className="flex flex-wrap items-center gap-2">
              {confirmRemove ? (
                <>
                  <span className="text-sm text-slate-100">Remove the key from this device?</span>
                  <Button variant="danger" onClick={removeKey}>
                    Yes, remove
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
                    No
                  </Button>
                </>
              ) : (
                <Button variant="secondary" onClick={() => setConfirmRemove(true)}>
                  Remove key
                </Button>
              )}
            </div>
          )}

          {status === "saved" && (
            <details className="rounded-xl border border-slate-500 p-3">
              <summary className="cursor-pointer text-sm font-medium text-slate-100">Protect the key with a passphrase (optional)</summary>
              <div className="mt-3 space-y-3">
                <p className="text-xs text-slate-300">
                  The key is stored scrambled and you type the passphrase each time you open the app. It does not protect against harmful browser extensions while the app is open. If you forget the passphrase, remove the key and add it again.
                </p>
                <Field label="New passphrase" htmlFor="pass1" hint={`At least ${MIN_PASSPHRASE_LENGTH} characters.`}>
                  <input id="pass1" type="password" value={pass} onChange={(e) => setPass(e.target.value)} className={inputClass} autoComplete="new-password" />
                </Field>
                <Field label="Repeat passphrase" htmlFor="pass2">
                  <input id="pass2" type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} className={inputClass} autoComplete="new-password" />
                </Field>
                <Button onClick={protect} disabled={!pass || !pass2}>
                  Protect key
                </Button>
              </div>
            </details>
          )}

          {status === "protected-unlocked" && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  settings.lock();
                  refresh();
                }}
              >
                Lock now
              </Button>
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await settings.disableProtection();
                    setMessage({ kind: "success", text: "Protection turned off." });
                    refresh();
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Turn off protection
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
