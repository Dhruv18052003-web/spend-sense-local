import { useState, type FormEvent } from "react";
import { useServices } from "../../app/services";
import type { Category, Expense } from "../../db/schema";
import { centsToString, formatMoney, parseAmountToCents } from "../../domain/money";
import { friendlyError } from "../../lib/errors";
import { Button, Field, inputClass, Notice } from "../ui";
import CategorySelect from "./CategorySelect";

/** One expense, with Edit and Delete. Editing fixes the wallet balance and leaves a note in the chat. */
export default function ExpenseRow({ expense, currency, categories, today }: { expense: Expense; currency: string; categories: readonly Category[]; today: string }) {
  const { ledger } = useServices();
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ label: expense.rawLabel, amount: centsToString(expense.amountCents), date: expense.spentAt, category: expense.categoryId });
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  function open() {
    setForm({ label: expense.rawLabel, amount: centsToString(expense.amountCents), date: expense.spentAt, category: expense.categoryId });
    setError("");
    setMode("edit");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(""); // never leave an old message on screen while a new save is in progress
    const cents = parseAmountToCents(form.amount);
    if (cents === null) return setError("Enter an amount above 0.");
    const changes: Parameters<typeof ledger.updateExpense>[1] = {};
    if (form.label.trim().toLowerCase() !== expense.rawLabel) changes.rawLabel = form.label;
    if (cents !== expense.amountCents) changes.amountCents = cents;
    if (form.date !== expense.spentAt) changes.spentAt = form.date;
    if (form.category !== expense.categoryId) changes.categoryId = form.category;
    if (Object.keys(changes).length === 0) return setMode("view");

    setBusy(true);
    try {
      await ledger.updateExpense(expense.id, changes);
      setMode("view");
    } catch (err) {
      setError(friendlyError(err, "Could not save the change."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await ledger.deleteExpense(expense.id);
    } catch (err) {
      setError(friendlyError(err, "Could not delete this expense."));
      setBusy(false);
    }
  }

  const id = `e${expense.id}`;
  if (mode === "edit") {
    return (
      <li className="rounded-xl bg-slate-500 p-3 text-slate-100">
        <form onSubmit={save} className="space-y-3" aria-label={`Edit ${expense.rawLabel}`} noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Item" htmlFor={`${id}-label`}>
              <input id={`${id}-label`} value={form.label} onChange={(e) => set("label")(e.target.value)} maxLength={255} className={inputClass} />
            </Field>
            <Field label="Amount" htmlFor={`${id}-amount`}>
              <input id={`${id}-amount`} inputMode="decimal" value={form.amount} onChange={(e) => set("amount")(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Date" htmlFor={`${id}-date`}>
              <input id={`${id}-date`} type="date" max={today} value={form.date} onChange={(e) => set("date")(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Category" htmlFor={`${id}-category`}>
              <CategorySelect id={`${id}-category`} value={form.category} onChange={set("category")} categories={categories} />
            </Field>
          </div>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save"}
            </Button>
            <Button variant="secondary" onClick={() => setMode("view")} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="rounded-xl bg-slate-500 p-3 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{expense.rawLabel}</p>
          <p className="text-xs text-slate-300">
            {expense.spentAt} · {expense.categoryId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{formatMoney(expense.amountCents, currency)}</span>
          {mode === "confirm-delete" ? (
            <>
              <span className="text-sm">Delete?</span>
              <Button variant="danger" onClick={remove} disabled={busy} aria-label={`Yes, delete ${expense.rawLabel}`}>
                Yes
              </Button>
              <Button variant="secondary" onClick={() => setMode("view")} disabled={busy}>
                No
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={open} aria-label={`Edit ${expense.rawLabel}`}>
                Edit
              </Button>
              <Button variant="secondary" onClick={() => { setError(""); setMode("confirm-delete"); }} aria-label={`Delete ${expense.rawLabel}`}>
                Delete
              </Button>
            </>
          )}
        </div>
      </div>
      {error && <div className="mt-2"><Notice kind="error">{error}</Notice></div>}
    </li>
  );
}
