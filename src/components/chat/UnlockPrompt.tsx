import { useState, type FormEvent } from "react";
import { useServices } from "../../app/services";
import { WrongPassphraseError } from "../../security/crypto";
import { Button, inputClass, Notice } from "../ui";

/** Shown in place of the message box while the key is protected and locked. */
export default function UnlockPrompt({ onUnlocked }: { onUnlocked: () => void }) {
  const { settings } = useServices();
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await settings.unlock(pass);
      setPass("");
      onUnlocked();
    } catch (err) {
      setError(err instanceof WrongPassphraseError ? err.message : "Could not unlock. Try again.");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2" aria-label="Unlock your key">
      <p className="text-sm text-slate-100">Your OpenAI key is protected. Enter your passphrase to chat.</p>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex gap-2">
        <input
          aria-label="Passphrase"
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          autoComplete="off"
          className={inputClass}
        />
        <Button type="submit" disabled={!pass}>
          Unlock
        </Button>
      </div>
    </form>
  );
}
