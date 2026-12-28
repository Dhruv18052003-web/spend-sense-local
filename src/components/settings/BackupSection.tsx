import { useEffect, useState, type ChangeEvent } from "react";
import { useServices } from "../../app/services";
import { formatMoney } from "../../domain/money";
import { downloadText } from "../../lib/download";
import { useLive } from "../../lib/useLive";
import { BackupError, MAX_BACKUP_BYTES, exportBackup, expensesToCsv, importBackup, parseBackup, type Backup } from "../../services/backup";
import { Button, inputClass, Notice, Section } from "../ui";

const today = () => new Date().toLocaleDateString("en-CA");

export default function BackupSection() {
  const { db, settings } = useServices();
  const [tick, setTick] = useState(0);
  const lastBackup = useLive(() => settings.getLastBackupAt(), [settings, tick]).value;
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [fileKey, setFileKey] = useState(0);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  async function exportJson() {
    try {
      const backup = await exportBackup(db);
      downloadText(`spend-sense-backup-${today()}.json`, JSON.stringify(backup, null, 2), "application/json");
      await settings.setLastBackupAt(Date.now());
      setTick((t) => t + 1);
      setMessage({ kind: "success", text: "Backup downloaded. Keep the file somewhere safe: it holds your expenses." });
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof BackupError ? e.message : "Could not create the backup." });
    }
  }

  async function exportCsv() {
    try {
      downloadText(`spend-sense-expenses-${today()}.csv`, expensesToCsv(await exportBackup(db)), "text/csv");
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof BackupError ? e.message : "Could not create the spreadsheet." });
    }
  }

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setPending(null);
    setMessage(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) return setMessage({ kind: "error", text: "That file is too large to be a backup from this app." });
    try {
      setPending(parseBackup(await file.text()));
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof BackupError ? err.message : "Could not read that file." });
    }
  }

  async function confirmImport() {
    if (!pending) return;
    try {
      const summary = await importBackup(db, pending);
      setMessage({
        kind: "success",
        text: `Restored ${summary.expenses} expenses and ${summary.income} income entries. Balance: ${formatMoney(summary.balanceCents, pending.profile.currency)}.`,
      });
      setPending(null);
      setFileKey((k) => k + 1);
    } catch {
      setMessage({ kind: "error", text: "The restore failed and nothing was changed." });
    }
  }

  return (
    <Section title="Backup and restore">
      <p className="text-sm text-slate-100">
        Your data lives only in this browser. If you clear site data, switch phones or the browser decides to free space, it is gone, so keep a backup.
        {" "}
        {lastBackup ? `Last backup: ${new Date(lastBackup).toLocaleDateString()}.` : "You have not made a backup yet."}
      </p>
      {persisted === false && (
        <p className="text-xs text-slate-300">This browser has not promised to keep your data when storage runs low. Backups are your safety net.</p>
      )}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportJson}>Download backup</Button>
        <Button variant="secondary" onClick={exportCsv}>
          Download expenses (spreadsheet)
        </Button>
      </div>

      <div className="space-y-2 border-t border-slate-500 pt-3">
        <label htmlFor="restore-file" className="block text-sm font-medium text-slate-100">
          Restore from a backup file
        </label>
        <input key={fileKey} id="restore-file" type="file" accept=".json,application/json" onChange={chooseFile} className={inputClass} />
        {pending && (
          <div className="space-y-2">
            <Notice kind="info">
              This backup has {pending.expenses.length} expenses and {pending.income.length} income entries from {pending.profile.name}, made on{" "}
              {new Date(pending.exportedAt).toLocaleDateString()}. Restoring <strong>replaces everything on this device</strong>. Your OpenAI key stays.
            </Notice>
            <div className="flex gap-2">
              <Button variant="danger" onClick={confirmImport}>
                Replace data on this device
              </Button>
              <Button variant="secondary" onClick={() => { setPending(null); setFileKey((k) => k + 1); }}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
