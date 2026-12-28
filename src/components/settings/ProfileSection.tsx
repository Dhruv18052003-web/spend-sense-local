import { useMemo, useState } from "react";
import { useServices } from "../../app/services";
import type { Profile } from "../../db/schema";
import { DomainError } from "../../domain/errors";
import { currencyOptions, timeZoneOptions } from "../../lib/form";
import { Button, Field, inputClass, Notice, Section } from "../ui";

export default function ProfileSection({ profile }: { profile: Profile }) {
  const { ledger } = useServices();
  const zones = useMemo(() => timeZoneOptions(), []);
  const currencies = useMemo(() => currencyOptions(), []);
  const [name, setName] = useState(profile.name);
  const [currency, setCurrency] = useState(profile.currency);
  const [timeZone, setTimeZone] = useState(profile.timeZone);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function save() {
    try {
      await ledger.updateProfile({ name, currency, timeZone });
      setMessage({ kind: "success", text: "Saved." });
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof DomainError ? e.message : "Could not save. Try again." });
    }
  }

  return (
    <Section title="Profile">
      <Field label="Name" htmlFor="p-name">
        <input id="p-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Currency" htmlFor="p-currency" hint="Only changes the label. Amounts are not converted.">
          <select id="p-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
            {(currencies.includes(currency) ? currencies : [currency, ...currencies]).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Time zone" htmlFor="p-zone">
          <select id="p-zone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={inputClass}>
            {(zones.includes(timeZone) ? zones : [timeZone, ...zones]).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </Field>
      </div>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Button onClick={save}>Save profile</Button>
    </Section>
  );
}
