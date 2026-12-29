import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isIos, isStandalone, useInstall, type InstallPromptEvent } from "./install";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A fake of what Chrome sends when the app can be installed. */
function installEvent(outcome: "accepted" | "dismissed" = "accepted") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as InstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

describe("detecting the platform", () => {
  it("recognises iPhone, iPad and an iPad posing as a Mac", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
    const ipadAsMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
    expect(isIos(iphone, 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5)).toBe(true);
    expect(isIos(ipadAsMac, 5)).toBe(true); // a touch screen means iPad
    expect(isIos(ipadAsMac, 0)).toBe(false); // a real Mac
    expect(isIos("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", 5)).toBe(false);
    expect(isIos("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120", 0)).toBe(false);
  });

  it("knows when it is running as an installed app", () => {
    expect(isStandalone()).toBe(false);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(display-mode: standalone)" }));
    expect(isStandalone()).toBe(true);
    vi.unstubAllGlobals();
    // iOS reports it through its own property instead.
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    try {
      expect(isStandalone()).toBe(true);
    } finally {
      delete (navigator as unknown as { standalone?: boolean }).standalone;
    }
    expect(isStandalone()).toBe(false);
  });
});

describe("useInstall", () => {
  it("can prompt only after the browser says the app is installable", () => {
    const { result } = renderHook(() => useInstall());
    expect(result.current.canPrompt).toBe(false);
    const event = installEvent();
    act(() => void window.dispatchEvent(event));
    expect(result.current.canPrompt).toBe(true);
    expect(event.defaultPrevented).toBe(true); // our own button replaces the browser's mini-bar
  });

  it("opens the browser's dialog once and reports the choice", async () => {
    const { result } = renderHook(() => useInstall());
    const event = installEvent("accepted");
    act(() => void window.dispatchEvent(event));
    let outcome = "";
    await act(async () => void (outcome = await result.current.install()));
    expect(outcome).toBe("accepted");
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canPrompt).toBe(false); // the event works only once
    await act(async () => void (outcome = await result.current.install()));
    expect(outcome).toBe("unavailable");
  });

  it("reports a refusal without complaining", async () => {
    const { result } = renderHook(() => useInstall());
    act(() => void window.dispatchEvent(installEvent("dismissed")));
    let outcome = "";
    await act(async () => void (outcome = await result.current.install()));
    expect(outcome).toBe("dismissed");
  });

  it("stops offering once the app is installed", () => {
    const { result } = renderHook(() => useInstall());
    act(() => void window.dispatchEvent(installEvent()));
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    expect(result.current).toMatchObject({ installed: true, canPrompt: false, needsManualSteps: false });
  });

  it("gives iPhone users manual steps, since Safari has no install dialog", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1");
    const { result } = renderHook(() => useInstall());
    expect(result.current).toMatchObject({ needsManualSteps: true, canPrompt: false });
  });
});
