import { useServices } from "../app/services";
import AddExpenseForm from "../components/add/AddExpenseForm";
import AddIncomeForm from "../components/add/AddIncomeForm";
import { useLive } from "../lib/useLive";

export default function Add() {
  const { ledger } = useServices();
  const data = useLive(async () => ({ profile: await ledger.getProfile(), today: await ledger.today(), categories: await ledger.listCategories() }), [ledger]).value;
  if (!data?.profile) return null;

  return (
    <section aria-label="Add by hand" className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Add by hand</h2>
        <p className="text-sm text-slate-300">Works without an OpenAI key and without internet.</p>
      </div>
      <AddExpenseForm currency={data.profile.currency} today={data.today} categories={data.categories} />
      <AddIncomeForm currency={data.profile.currency} today={data.today} />
    </section>
  );
}
