import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

describe("privacy note", () => {
  it("is open before setup, with no menu", async () => {
    await renderApp("/privacy", { profile: false });
    const note = await screen.findByRole("article", { name: "Privacy" });
    expect(within(note).getByText(/no server that belongs to this app/)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
  });

  it("is linked from every screen's footer, and says what is and is not sent", async () => {
    await renderApp("/");
    const link = await screen.findByRole("link", { name: "Privacy" });
    expect(link).toHaveAttribute("href", "#/privacy");
    await renderApp("/privacy");
    const note = await screen.findAllByRole("article", { name: "Privacy" });
    const text = note[0]!.textContent!;
    expect(text).toMatch(/your message, today's date, your time zone/i);
    expect(text).toMatch(/Your name, your backups/);
    expect(text).toMatch(/Adding things by hand on the Add page sends nothing at all/);
    expect(text).toMatch(/monthly spending limit/);
    expect(text).toMatch(/GitHub Pages/);
  });

  it("is reachable from the footer by a click", async () => {
    await renderApp("/privacy");
    await screen.findByRole("article", { name: "Privacy" });
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeInTheDocument(); // menu shows once set up
    await userEvent.click(screen.getByRole("link", { name: "Chat" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Dhruv" })).toBeInTheDocument();
  });
});
