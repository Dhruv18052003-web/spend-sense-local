import { Link } from "react-router-dom";
import { useServices } from "../app/services";
import { Notice } from "../components/ui";
import { formatMoney } from "../domain/money";
import { useLive } from "../lib/useLive";

const BACKUP_REMINDER_DAYS = 30;

export default function Home() {
  const { ledger, settings } = useServices();
  async function needsBackup(): Promise<boolean> {
    const hasExpenses = (await ledger.listExpenses({ limit: 1 })).count > 0;
    const last = await settings.getLastBackupAt();
    return hasExpenses && (last === null || (Date.now() - last) / 86_400_000 > BACKUP_REMINDER_DAYS);
  }

  const data = useLive(
    async () => ({
      profile: await ledger.getProfile(),
      balance: await ledger.getBalanceCents(),
      keyStatus: await settings.keyStatus(),
      lastBackup: await settings.getLastBackupAt(),
      needsBackup: await needsBackup(),
    }),
    [ledger, settings],
  ).value;

  if (!data?.profile) return null;
  const { profile, balance, keyStatus, lastBackup, needsBackup: showBackupReminder } = data;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Welcome, {profile.name}</h2>
        <p className="mt-1 text-slate-200">
          Balance: <strong>{formatMoney(balance, profile.currency)}</strong>
        </p>
      </div>

      {keyStatus === "none" && (
        <Notice kind="info">
          Chat needs your OpenAI key. <Link to="/settings" className="underline">Add it in Settings</Link>.
        </Notice>
      )}
      {keyStatus === "protected-locked" && (
        <Notice kind="info">
          Your key is locked. <Link to="/settings" className="underline">Unlock it in Settings</Link> to use chat.
        </Notice>
      )}
      {showBackupReminder && (
        <Notice kind="info">
          {lastBackup ? "It has been a while since your last backup." : "You have not made a backup yet."}{" "}
          <Link to="/settings" className="underline">Download one in Settings</Link>.
        </Notice>
      )}

      <p className="text-sm text-slate-300">Chat and the expenses list arrive in the next milestones. Your data stays on this device, and your OpenAI key is sent only to OpenAI.</p>
    </section>
  );
}
