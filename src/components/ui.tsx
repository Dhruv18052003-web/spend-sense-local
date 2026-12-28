import type { ButtonHTMLAttributes, ReactNode } from "react";

export const inputClass =
  "w-full rounded-xl border border-slate-300 bg-slate-200 px-3 py-2 text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-60";

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary: "bg-slate-200 text-slate-900 hover:bg-slate-100 font-semibold",
    secondary: "border border-slate-400 text-slate-100 hover:bg-slate-500",
    danger: "bg-red-200 text-red-900 hover:bg-red-100 font-semibold",
  }[variant];
  return <button type="button" className={`rounded-xl px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`} {...props} />;
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-100">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-slate-300">{hint}</p>}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "info" | "success" | "error"; children: ReactNode }) {
  const styles = {
    info: "border-slate-400 bg-slate-500 text-slate-100",
    success: "border-green-300 bg-green-900/40 text-green-100",
    error: "border-red-300 bg-red-900/40 text-red-100",
  }[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-2 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-2xl border border-slate-500 bg-slate-700/60 p-4">
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      {children}
    </section>
  );
}
