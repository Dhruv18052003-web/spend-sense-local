import { useState, type FormEvent } from "react";
import { useServices } from "../../app/services";
import { formatMoney, parseAmountToCents } from "../../domain/money";
import { friendlyError } from "../../lib/errors";
import { Button, Field, inputClass, Notice, Section } from "../ui";

/** Add money you received, by hand. */
export default function AddIncomeForm({ currency, today }: { currency: string; today: string }) {
  const { ledger } = useServices();
  const [source, setSource] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const cents = parseAmountToCents(amount);
    if (cents === null) return setMessage({ kind: "error", text: "Enter an amount above 0." });
    setBusy(true);
    try {
      const { balanceCents } = await ledger.addIncome({ source, amountCents: cents, receivedAt: date || undefined });
      setMessage({ kind: "success", text: `Added ${formatMoney(cents, currency)}. Balance: ${formatMoney(balanceCents, currency)}.` });
      setSource("");
      setAmount("");
    } catch (err) {
      setMessage({ kind: "error", text: friendlyError(err, "Could not add the money.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add money you received">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From (optional)" htmlFor="i-source" hint="For example salary or a gift.">
            <input id="i-source" value={source} onChange={(e) => setSource(e.target.value)} maxLength={255} className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Amount received" htmlFor="i-amount" hint={currency}>
            <input id="i-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Date received" htmlFor="i-date">
            <input id="i-date" type="date" max={today} value={date || today} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
        </div>
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button type="submit" disabled={busy}>
          Add money
        </Button>
      </form>
    </Section>
  );
}
