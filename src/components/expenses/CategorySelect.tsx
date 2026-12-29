import type { Category } from "../../db/schema";
import { inputClass } from "../ui";

/** The category picker. Shows the id as the app stores it, with the description as a hint. */
export default function CategorySelect({ id, value, onChange, categories, extra }: { id: string; value: string; onChange: (value: string) => void; categories: readonly Category[]; extra?: { value: string; label: string } }) {
  const known = categories.some((c) => c.id === value);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {!known && value && !extra?.value.startsWith(value) && <option value={value}>{value}</option>}
      {categories.map((c) => (
        <option key={c.id} value={c.id} title={c.description}>
          {c.id}
        </option>
      ))}
      {extra && <option value={extra.value}>{extra.label}</option>}
    </select>
  );
}
