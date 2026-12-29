import { useState } from "react";
import { Link } from "react-router-dom";
import { useServices } from "../app/services";
import ExpenseRow from "../components/expenses/ExpenseRow";
import { Button } from "../components/ui";
import { useLive } from "../lib/useLive";

const PAGE = 50;

export default function Expenses() {
  const { ledger } = useServices();
  const [limit, setLimit] = useState(PAGE);
  const data = useLive(
    async () => ({
      profile: await ledger.getProfile(),
      today: await ledger.today(),
      categories: await ledger.listCategories(),
      list: await ledger.listExpenses({ limit }),
    }),
    [ledger, limit],
  ).value;

  if (!data?.profile) return null;
  const { profile, today, categories, list } = data;

  return (
    <section aria-label="Expenses" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Your expenses</h2>
        <p className="text-sm text-slate-300">{list.count} in total</p>
      </div>

      {list.count === 0 ? (
        <p className="text-slate-200">
          No expenses yet. Tell the <Link to="/" className="underline">chat</Link> what you spent, or use <Link to="/add" className="underline">Add</Link> to enter one by hand.
        </p>
      ) : (
        <ul className="space-y-3">
          {list.results.map((expense) => (
            <ExpenseRow key={expense.id} expense={expense} currency={profile.currency} categories={categories} today={today} />
          ))}
        </ul>
      )}

      {list.results.length < list.count && (
        <Button variant="secondary" className="w-full" onClick={() => setLimit((n) => n + PAGE)}>
          Show more ({list.count - list.results.length} left)
        </Button>
      )}
    </section>
  );
}
