import { AiError, listModels, parseMessage } from "./openai";
import { addExpense, db } from "./db";

const out = document.getElementById("out") as HTMLPreElement;

/** Everything the automated check drives, exposed on one object. */
const spike = {
  listModels,
  parseMessage,
  async errorKind(fn: () => Promise<unknown>) {
    try {
      await fn();
      return "no error";
    } catch (e) {
      return e instanceof AiError ? e.kind : `other: ${String(e)}`;
    }
  },
  async cspProbe(url: string) {
    try {
      await fetch(url, { mode: "no-cors" });
      return "allowed";
    } catch {
      return "blocked";
    }
  },
  db: {
    async reset() {
      await db.delete();
      await db.open();
    },
    async saveSettings(key: string, value: string) {
      await db.settings.put({ key, value });
    },
    async readSettings(key: string) {
      return (await db.settings.get(key))?.value ?? null;
    },
    async setWallet(cents: number) {
      await db.wallet.put({ id: 1, balanceCents: cents });
    },
    addExpense,
    async snapshot() {
      return {
        expenses: await db.expenses.count(),
        balanceCents: (await db.wallet.get(1))?.balanceCents ?? null,
      };
    },
  },
  async storage() {
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
    const asked = navigator.storage?.persist ? await navigator.storage.persist() : null;
    const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    return { persistedBefore: persisted, persistGranted: asked, quotaMB: estimate?.quota ? Math.round(estimate.quota / 1e6) : null };
  },
};

(window as unknown as { spike: typeof spike }).spike = spike;
out.textContent = "spike loaded";
