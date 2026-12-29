import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useServices } from "../app/services";
import InstallNotice from "../components/InstallNotice";
import MessageBubble from "../components/chat/MessageBubble";
import UnlockPrompt from "../components/chat/UnlockPrompt";
import { Button, inputClass, Notice } from "../components/ui";
import { formatMoney } from "../domain/money";
import { useLive } from "../lib/useLive";
import { useOnlineStatus } from "../lib/useOnlineStatus";
import type { SendResult } from "../services/chat";
import { MAX_MESSAGE_CHARS } from "../services/chat";

const SHOWN = 100;
const BACKUP_REMINDER_DAYS = 30;
const EXAMPLES = ["Chips 50", "Salary aayi 25000", "food ka kharcha last month?"];

type Problem = Exclude<SendResult, { status: "ok" }>;

export default function Chat() {
  const { ledger, settings, chat } = useServices();
  const online = useOnlineStatus();
  const [refresh, setRefresh] = useState(0);
  const [input, setInput] = useState("");
  /** The message being handled: shown at once, until the saved copy arrives from the database. */
  const [inFlight, setInFlight] = useState<{ text: string; untilId: number | null } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const data = useLive(async () => {
    const last = await settings.getLastBackupAt();
    const hasExpenses = (await ledger.listExpenses({ limit: 1 })).count > 0;
    return {
      profile: await ledger.getProfile(),
      balance: await ledger.getBalanceCents(),
      messages: await ledger.listMessages(SHOWN),
      keyStatus: await settings.keyStatus(),
      backupDue: hasExpenses && (last === null || (Date.now() - last) / 86_400_000 > BACKUP_REMINDER_DAYS),
      neverBackedUp: last === null,
    };
  }, [ledger, settings, refresh]).value;

  const lastId = data?.messages.at(-1)?.id ?? 0;
  const thinking = inFlight !== null && inFlight.untilId === null;
  // The temporary bubble goes away by itself once the saved copy of the exchange has arrived.
  const arrived = inFlight?.untilId != null && lastId >= inFlight.untilId;
  const shownInFlight = inFlight && !arrived ? inFlight : null;

  // Keep the newest line in view.
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [lastId, shownInFlight, problem]);

  if (!data?.profile) return null;
  const { profile, balance, messages, keyStatus, backupDue, neverBackedUp } = data;
  const canChat = keyStatus === "saved" || keyStatus === "protected-unlocked";

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || thinking || !canChat || !online) return;
    setInput("");
    setProblem(null);
    setInFlight({ text, untilId: null });
    const result = await chat.send(text);
    if (result.status === "ok") {
      setInFlight({ text, untilId: result.assistant.id });
    } else {
      setInFlight(null);
      setInput(text); // keep what they typed so they can send it again
      setProblem(result);
    }
    inputRef.current?.focus();
  }

  return (
    <section aria-label="Chat" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Welcome, {profile.name}</h2>
        <p className="text-slate-200">
          Balance <strong className="text-slate-50">{formatMoney(balance, profile.currency)}</strong>
        </p>
      </div>

      {keyStatus === "none" && (
        <Notice kind="info">
          Chat needs your OpenAI key. <Link to="/settings" className="underline">Add it in Settings</Link>. You can still add expenses by hand on the Add page.
        </Notice>
      )}
      {backupDue && (
        <Notice kind="info">
          {neverBackedUp ? "You have not made a backup yet." : "It has been a while since your last backup."}{" "}
          <Link to="/settings" className="underline">Download one in Settings</Link>.
        </Notice>
      )}

      <InstallNotice show={messages.length > 0} />

      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        className="h-[52vh] min-h-64 space-y-3 overflow-y-auto rounded-2xl border border-slate-500 bg-slate-700/60 p-3"
      >
        {messages.length === 0 && !shownInFlight && (
          <>
            <MessageBubble role="assistant">Hello. Tell me an expense you made, add money, or ask a spending question. I understand English, Hindi and Hinglish.</MessageBubble>
            {canChat && (
              <div className="flex flex-wrap gap-2" aria-label="Examples">
                {EXAMPLES.map((example) => (
                  <Button key={example} variant="secondary" onClick={() => { setInput(example); inputRef.current?.focus(); }}>
                    {example}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}

        {messages.map((m) => (
          <MessageBubble key={m.id} role={m.role}>
            {m.content}
          </MessageBubble>
        ))}

        {shownInFlight && <MessageBubble role="user">{shownInFlight.text}</MessageBubble>}
        {thinking && (
          <div role="status" className="mr-auto rounded-2xl bg-slate-500 px-4 py-3 text-sm text-white">
            Thinking...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {problem && (
        <Notice kind={problem.status === "error" ? "error" : "info"}>
          {problem.message}
          {problem.status === "blocked" && problem.reason === "no_key" && <> <Link to="/settings" className="underline">Open Settings</Link>.</>}
        </Notice>
      )}

      {keyStatus === "protected-locked" ? (
        <UnlockPrompt onUnlocked={() => setRefresh((n) => n + 1)} />
      ) : (
        <form onSubmit={submit} className="flex gap-2">
          <input
            ref={inputRef}
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={MAX_MESSAGE_CHARS}
            placeholder={!canChat ? "Add your OpenAI key to chat" : !online ? "You are offline" : 'Try: "Today I spent 450 on groceries"'}
            disabled={!canChat || !online}
            autoComplete="off"
            className={inputClass}
          />
          <Button type="submit" disabled={!canChat || !online || thinking || !input.trim()}>
            Send
          </Button>
        </form>
      )}
      {!online && canChat && <p className="text-xs text-slate-300">Chat needs internet. You can still add expenses by hand and look at your list.</p>}
    </section>
  );
}
