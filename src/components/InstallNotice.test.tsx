import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InstallPromptEvent } from "../lib/install";
import { FakeAi } from "../test/fakeAi";
import { renderApp } from "../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function installable() {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as InstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: "accepted" });
  act(() => void window.dispatchEvent(event));
  return event;
}

async function chat(withHistory: boolean) {
  const view = await renderApp("/", { ai: new FakeAi(), key: true });
  if (withHistory) await view.services.ledger.addMessage("assistant", "an earlier message");
  await screen.findByRole("heading", { name: "Welcome, Dhruv" });
  return view;
}

describe("the install suggestion on the chat screen", () => {
  it("waits until the app has been used a little", async () => {
    await chat(false);
    installable();
    expect(screen.queryByText(/Install Spend Sense/)).not.toBeInTheDocument();
  });

  it("offers a real install button once there is history, and uses the browser's dialog", async () => {
    await chat(true);
    const event = installable();
    await userEvent.click(await screen.findByRole("button", { name: "Install" }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it("goes away for good after 'Not now'", async () => {
    const view = await chat(true);
    installable();
    await userEvent.click(await screen.findByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByText(/Install Spend Sense/)).not.toBeInTheDocument());
    expect(await view.services.settings.isDismissed("install")).toBe(true);
    view.unmount();

    await renderApp("/", { services: view.services });
    await screen.findByRole("heading", { name: "Welcome, Dhruv" });
    installable();
    expect(screen.queryByText(/Install Spend Sense/)).not.toBeInTheDocument();
  });

  it("explains the Share menu on an iPhone, where there is no install button", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1");
    await chat(true);
    expect(await screen.findByText(/tap the Share button in your browser, then "Add to Home Screen"/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install" })).not.toBeInTheDocument();
  });

  it("stays quiet when the app is already installed", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(display-mode: standalone)", addEventListener() {}, removeEventListener() {} }));
    await chat(true);
    installable();
    expect(screen.queryByText(/Install Spend Sense/)).not.toBeInTheDocument();
  });
});

describe("the install section in Settings", () => {
  async function settings() {
    await renderApp("/settings");
    await screen.findByRole("heading", { name: "Settings" });
    return screen.getByRole("region", { name: "Install on this device" });
  }

  it("says why there is no button when the browser has not offered one", async () => {
    const section = await settings();
    expect(section).toHaveTextContent("has not offered to install");
  });

  it("installs from here too, even after the banner was closed", async () => {
    const section = await settings();
    const event = installable();
    await userEvent.click(await screen.findByRole("button", { name: "Install" }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Installed\. You can open it/)).toBeInTheDocument();
    expect(section).toBeInTheDocument();
  });
});
