import type { ReactNode } from "react";

/** One line of the conversation. Text is shown as plain text (never as HTML), with line breaks kept for lists. */
export default function MessageBubble({ role, children }: { role: "user" | "assistant"; children: ReactNode }) {
  return (
    <div
      data-role={role}
      className={`max-w-[88%] whitespace-pre-line break-words rounded-2xl px-4 py-3 text-sm sm:text-base ${
        role === "user" ? "ml-auto bg-slate-200 text-slate-900" : "mr-auto bg-slate-500 text-slate-100"
      }`}
    >
      {children}
    </div>
  );
}
