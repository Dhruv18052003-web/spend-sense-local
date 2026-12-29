import { useCallback, useEffect, useState } from "react";

/** The browser's "offer to install" event. Only Chrome-family browsers send it. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** True when the app is already running as an installed app (home screen icon), on any platform. */
export function isStandalone(): boolean {
  const iosFlag = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return iosFlag || (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches);
}

/** iPhone, iPad, or an iPad that pretends to be a Mac. These need manual "Add to Home Screen" steps. */
export function isIos(userAgent: string = navigator.userAgent, touchPoints: number = navigator.maxTouchPoints ?? 0): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
}

export interface InstallState {
  /** The browser can show its own install dialog right now. */
  canPrompt: boolean;
  /** An iPhone or iPad browser: install by hand through the Share menu. */
  needsManualSteps: boolean;
  /** Already installed or running as an installed app. */
  installed: boolean;
  /** Opens the browser's install dialog. Resolves with what the user chose. */
  install: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

export function useInstall(): InstallState {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the browser's own mini-bar away; we show our own button
      setEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!event) return "unavailable" as const;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null); // the event can be used only once
    return outcome;
  }, [event]);

  return { canPrompt: !!event && !installed, needsManualSteps: isIos() && !installed, installed, install };
}
