import { useRef, useState, type FormEvent } from "react";
import { useServices } from "../../app/services";
import type { Category } from "../../db/schema";
import { isValidCategoryId, MISC_ID, tidyCategoryId } from "../../domain/categories";
import { formatMoney, parseAmountToCents } from "../../domain/money";
import { friendlyError } from "../../lib/errors";
import CategorySelect from "../expenses/CategorySelect";
import { Button, Field, inputClass, Notice, Section } from "../ui";

const NEW = "__new__";

/** Add an expense by hand. Needs no OpenAI key and no internet. */
export default function AddExpenseForm({ currency, today, categories }: { currency: string; today: string; categories: readonly Category[] }) {
  const { ledger } = useServices();
  const labelRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState(MISC_ID);
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const cents = parseAmountToCents(amount);
    if (!label.trim()) return setMessage({ kind: "error", text: "Enter what you spent it on." });
    if (cents === null) return setMessage({ kind: "error", text: "Enter an amount above 0." });

    let categoryId = category;
    if (category === NEW) {
      categoryId = tidyCategoryId(newName);
      if (!isValidCategoryId(categoryId)) return setMessage({ kind: "error", text: "Name the new category with letters, for example food_snacks." });
    }

    setBusy(true);
    try {
      const { expense, balanceCents } = await ledger.addExpense({ label, amountCents: cents, categoryId, spentAt: date || undefined });
      setMessage({ kind: "success", text: `Added ${expense.rawLabel} ${formatMoney(cents, currency)}. Balance: ${formatMoney(balanceCents, currency)}.` });
      setLabel("");
      setAmount("");
      if (category === NEW) {
        setCategory(categoryId);
        setNewName("");
      }
      labelRef.current?.focus();
    } catch (err) {
      setMessage({ kind: "error", text: friendlyError(err, "Could not add the expense.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add an expense">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="What was it for?" htmlFor="x-label">
            <input id="x-label" ref={labelRef} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={255} className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Amount" htmlFor="x-amount" hint={currency}>
            <input id="x-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Date" htmlFor="x-date">
            <input id="x-date" type="date" max={today} value={date || today} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Category" htmlFor="x-category">
            <CategorySelect id="x-category" value={category} onChange={setCategory} categories={categories} extra={{ value: NEW, label: "New category..." }} />
          </Field>
        </div>
        {category === NEW && (
          <Field label="New category name" htmlFor="x-new" hint="Start with a group word so questions find it, for example food_snacks.">
            <input id="x-new" value={newName} onChange={(e) => setNewName(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>
        )}
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button type="submit" disabled={busy}>
          Add expense
        </Button>
      </form>
    </Section>
  );
}
