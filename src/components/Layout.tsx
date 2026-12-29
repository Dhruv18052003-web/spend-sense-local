import type { ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useOnlineStatus } from "../lib/useOnlineStatus";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm transition ${isActive ? "bg-slate-200 text-slate-900" : "text-slate-100 hover:bg-slate-500 hover:text-white"}`;

/** The rounded card every screen sits in. */
export function Frame({ nav, children }: { nav?: boolean; children: ReactNode }) {
  const online = useOnlineStatus();
  return (
    <div className="min-h-screen bg-slate-200 px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-4xl flex-col rounded-3xl border border-slate-500 bg-slate-700 p-4 shadow-xl sm:p-6">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-500 bg-slate-600 px-4 py-3">
          <h1 className="text-xl font-bold text-slate-100">Spend Sense Local</h1>
          {nav && (
            <nav aria-label="Main" className="flex gap-2">
              <NavLink to="/" end className={linkClass}>
                Chat
              </NavLink>
              <NavLink to="/expenses" className={linkClass}>
                Expenses
              </NavLink>
              <NavLink to="/add" className={linkClass}>
                Add
              </NavLink>
              <NavLink to="/settings" className={linkClass}>
                Settings
              </NavLink>
            </nav>
          )}
        </header>

        <main className="flex-1 rounded-2xl border border-slate-500 bg-slate-600 p-4 text-slate-100">{children}</main>

        <footer className="mt-4 flex items-center justify-between text-xs text-slate-300">
          <span>
            Version {__APP_VERSION__} ·{" "}
            {/* A plain link, not a router link: the error screen also uses this footer, outside the router. */}
            <a href="#/privacy" className="underline">
              Privacy
            </a>
          </span>
          <span role="status">{online ? "Online" : "Offline: the app still opens, chat needs internet"}</span>
        </footer>
      </div>
    </div>
  );
}

export default function Layout() {
  return (
    <Frame nav>
      <Outlet />
    </Frame>
  );
}
