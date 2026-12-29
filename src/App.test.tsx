import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "./test/render";

describe("App shell", () => {
  it("shows a finished setup the home page with the name and balance", async () => {
    await renderApp("/");
    expect(await screen.findByRole("heading", { name: "Welcome, Dhruv" })).toBeInTheDocument();
    expect(screen.getByText("INR 5000.00")).toBeInTheDocument();
    expect(screen.getByText(/Version 0\.0\.0-test/)).toBeInTheDocument();
  });

  it("navigates to settings from the menu", async () => {
    await renderApp("/");
    await userEvent.click(await screen.findByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
  });

  it("shows a friendly page for unknown addresses", async () => {
    await renderApp("/nope");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to chat" })).toBeInTheDocument();
  });

  it("sends a brand new visitor to setup, with no menu", async () => {
    await renderApp("/settings", { profile: false });
    expect(await screen.findByRole("heading", { name: "Set up Spend Sense" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
  });

  it("does not show setup again once it is done", async () => {
    await renderApp("/setup");
    expect(await screen.findByRole("heading", { name: "Welcome, Dhruv" })).toBeInTheDocument();
  });
});
