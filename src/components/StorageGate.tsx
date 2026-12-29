import { useEffect, useState, type ReactNode } from "react";
import { useServices } from "../app/services";
import { Frame } from "./Layout";

/**
 * Opens the database before showing the app. Some browsers refuse to store data (certain private windows, strict
 * settings, a full disk), and without this the user would see a blank page.
 */
export default function StorageGate({ children }: { children: ReactNode }) {
  const { db } = useServices();
  const [state, setState] = useState<"checking" | "ready" | "blocked">("checking");

  useEffect(() => {
    let cancelled = false;
    db.open().then(
      () => !cancelled && setState("ready"),
      () => !cancelled && setState("blocked"),
    );
    return () => {
      cancelled = true;
    };
  }, [db]);

  if (state === "ready") return <>{children}</>;
  if (state === "checking") return <Frame><p className="text-slate-300">Loading...</p></Frame>;
  return (
    <Frame>
      <section role="alert" className="space-y-3">
        <h2 className="text-lg font-semibold">This browser is not letting the app save data</h2>
        <p className="text-slate-100">Spend Sense keeps everything on your device, so it needs permission to store data here. This usually happens in a private or incognito window, or when the browser's storage is turned off or full.</p>
        <p className="text-slate-100">Open the app in a normal window, check your browser's site-data settings, or free up some space, then reload.</p>
        <button type="button" onClick={() => location.reload()} className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100">
          Reload
        </button>
      </section>
    </Frame>
  );
}
