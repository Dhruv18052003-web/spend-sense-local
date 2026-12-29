import { Component, type ErrorInfo, type ReactNode } from "react";
import { Frame } from "./Layout";

/** Catches an unexpected crash while drawing a screen, so the user sees a calm message instead of a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Nothing is sent anywhere. The details stay in this browser's console for whoever is debugging.
    console.error("The app hit an unexpected error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Frame>
        <section role="alert" className="space-y-3">
          <h2 className="text-lg font-semibold">Something went wrong</h2>
          <p className="text-slate-100">Your expenses are safe on this device. Reloading usually fixes it.</p>
          <button type="button" onClick={() => location.reload()} className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100">
            Reload
          </button>
        </section>
      </Frame>
    );
  }
}
