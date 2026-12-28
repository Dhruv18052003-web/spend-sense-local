import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useServices } from "../app/services";
import ApiKeyForm, { type TestedKey } from "../components/ApiKeyForm";
import KeyGuide from "../components/KeyGuide";
import { Button, Field, inputClass, Notice } from "../components/ui";
import { detectTimeZone } from "../domain/dates";
import { DomainError } from "../domain/errors";
import { currencyOptions, guessCurrency, parseStartingAmount, timeZoneOptions } from "../lib/form";

export default function Setup() {
  const { ledger, settings } = useServices();
  const navigate = useNavigate();

  const zones = useMemo(() => timeZoneOptions(), []);
  const currencies = useMemo(() => currencyOptions(), []);
  const detected = useMemo(() => detectTimeZone(), []);

  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [timeZone, setTimeZone] = useState(detected);
  const [currency, setCurrency] = useState(guessCurrency(detected));
  const [error, setError] = useState("");
  const [tested, setTested] = useState<TestedKey | null>(null);
  const [model, setModel] = useState("");
  const [saving, setSaving] = useState(false);

  function next(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter your name.");
    if (parseStartingAmount(amount) === null) return setError("Enter the amount you want to start with. Use 0 if you want to start from nothing.");
    setError("");
    setStep(2);
  }

  async function finish(withKey: boolean) {
    setSaving(true);
    setError("");
    try {
      await ledger.createProfile({ name, currency, timeZone, startingBalanceCents: parseStartingAmount(amount) ?? 0 });
      if (withKey && tested) {
        await settings.saveApiKey(tested.key);
        const chosen = model || tested.defaultModel;
        if (chosen) await settings.setModel(chosen);
      }
      // Ask the browser not to clear our data when storage is low. It may say no; backups cover that.
      void navigator.storage?.persist?.().catch(() => undefined);
      navigate("/", { replace: true });
    } catch (e) {
      setSaving(false);
      if (e instanceof DomainError && e.code !== "profile_exists") {
        setStep(1);
        setError(e.message);
      } else {
        setError("Something went wrong saving your setup. Please try again.");
      }
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <header className="text-center">
        <h2 className="text-2xl font-bold text-slate-100">Set up Spend Sense</h2>
        <p className="mt-1 text-sm text-slate-300">Step {step} of 2. Everything stays on this device.</p>
      </header>

      {error && <Notice kind="error">{error}</Notice>}

      {step === 1 && (
        <form onSubmit={next} className="space-y-4" noValidate>
          <Field label="Your name" htmlFor="name">
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="given-name" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount to track" htmlFor="amount" hint="What you have right now. You can add income later.">
              <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Currency" htmlFor="currency">
              <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Time zone" htmlFor="timezone" hint='Used for "today" and "yesterday".'>
            <select id="timezone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={inputClass}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </Field>
          <Button type="submit" className="w-full">
            Next
          </Button>
        </form>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-100">
            Chat uses OpenAI to understand what you type, in English, Hindi or Hinglish. You use your own key, so there is no account here and no one else sees your data.
          </p>
          <KeyGuide />
          <ApiKeyForm id="api-key" onTested={setTested} onReset={() => setTested(null)} disabled={saving} />

          {tested && tested.models.length > 0 && (
            <Field label="Model" htmlFor="model" hint="Smaller models are cheaper and faster. You can change this later in Settings.">
              <select id="model" value={model || tested.defaultModel || ""} onChange={(e) => setModel(e.target.value)} className={inputClass}>
                {tested.models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => finish(true)} disabled={!tested || saving}>
              {saving ? "Saving..." : "Save and finish"}
            </Button>
            <Button variant="secondary" onClick={() => finish(false)} disabled={saving}>
              Skip for now
            </Button>
            <Button variant="secondary" onClick={() => setStep(1)} disabled={saving}>
              Back
            </Button>
          </div>
          <p className="text-xs text-slate-300">
            Skipping is fine: you can add the key later in Settings. Chat needs it, but you can still look at your expenses and back them up without one.
          </p>
        </div>
      )}
    </div>
  );
}
