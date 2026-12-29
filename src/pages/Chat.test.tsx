import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError } from "../ai/openai";
import { FakeAi, parsed } from "../test/fakeAi";
import { renderApp } from "../test/render";

afterEach(() => vi.restoreAllMocks());

async function openChat(options: { key?: boolean; ai?: FakeAi } = {}) {
  const ai = options.ai ?? new FakeAi();
  const view = await renderApp("/", { ai, key: options.key ?? true });
  await screen.findByRole("heading", { name: "Welcome, Dhruv" });
  await waitFor(() => expect(screen.queryByText("Checking...")).not.toBeInTheDocument());
  return { ai, ...view };
}
const log = () => screen.getByRole("log", { name: "Conversation" });
const say = async (text: string) => {
  await userEvent.type(screen.getByLabelText("Message"), text);
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
};

describe("an empty chat", () => {
  it("greets, shows the balance and offers examples that fill the box", async () => {
    await openChat();
    expect(screen.getByText("INR 5000.00")).toBeInTheDocument();
    expect(within(log()).getByText(/Tell me an expense you made/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Chips 50" }));
    expect(screen.getByLabelText("Message")).toHaveValue("Chips 50");
    expect(screen.getByLabelText("Message")).toHaveFocus();
  });

  it("does not offer Send until there is something to send", async () => {
    await openChat();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Message"), "   ");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("limits the message length in the box", async () => {
    await openChat();
    expect(screen.getByLabelText("Message")).toHaveAttribute("maxlength", "1000");
  });
});

describe("sending a message", () => {
  it("shows the exchange, empties the box, and updates the balance", async () => {
    const { ai } = await openChat();
    ai.next(parsed({ intent: "log_expense", item: "biscuits", amount: 35, category: { id: "food_packaged_snacks", description: null } }));
    await say("Biscuits 35");

    expect(await within(log()).findByText("Noted: biscuits INR 35.00. Balance: INR 4965.00.")).toBeInTheDocument();
    expect(within(log()).getByText("Biscuits 35")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toHaveValue("");
    expect(screen.getByText("INR 4965.00")).toBeInTheDocument();
    expect(within(log()).getAllByText("Biscuits 35")).toHaveLength(1); // the temporary bubble is gone, not doubled
    expect(screen.queryByText("Thinking...")).not.toBeInTheDocument();
  });

  it("submits with the Enter key", async () => {
    const { ai } = await openChat();
    ai.next(parsed({ intent: "greeting", reply: "Hello there!" }));
    await userEvent.type(screen.getByLabelText("Message"), "hi{Enter}");
    expect(await within(log()).findByText("Hello there!")).toBeInTheDocument();
  });

  it("shows the message and 'Thinking...' while waiting, and blocks a second send", async () => {
    const { ai } = await openChat();
    let release!: () => void;
    ai.gate = new Promise<void>((resolve) => (release = resolve));
    ai.next(parsed({ intent: "greeting", reply: "Hello!" }));
    await say("hi");

    expect(within(log()).getByText("hi")).toBeInTheDocument();
    expect(screen.getByText("Thinking...")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Message"), "second");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    await act(async () => release());
    expect(await within(log()).findByText("Hello!")).toBeInTheDocument();
    expect(screen.queryByText("Thinking...")).not.toBeInTheDocument();
    expect(ai.parseCalls).toHaveLength(1);
  });

  it("asks a follow-up and completes it from a plain number", async () => {
    const { ai } = await openChat();
    ai.next(parsed({ intent: "log_expense", item: "coffee", reply: "How much did the coffee cost?" }));
    await say("Bought coffee");
    expect(await within(log()).findByText("How much did the coffee cost?")).toBeInTheDocument();

    await say("50");
    expect(await within(log()).findByText("Noted: coffee INR 50.00. Balance: INR 4950.00.")).toBeInTheDocument();
    expect(ai.parseCalls).toHaveLength(1);
  });

  it("keeps the text and explains when the AI fails, and saves nothing", async () => {
    const { ai, services } = await openChat();
    ai.next(new AiError("rate_limit", "OpenAI says there are too many requests right now. Wait a moment and try again."));
    await say("Biscuits 35");

    expect(await screen.findByRole("alert")).toHaveTextContent("too many requests");
    expect(screen.getByLabelText("Message")).toHaveValue("Biscuits 35");
    expect(within(log()).queryByText("Biscuits 35")).not.toBeInTheDocument();
    expect(await services.ledger.getBalanceCents()).toBe(500000);

    ai.next(parsed({ intent: "log_expense", item: "biscuits", amount: 35 }));
    await userEvent.click(screen.getByRole("button", { name: "Send" })); // resend as is
    expect(await within(log()).findByText(/Noted: biscuits/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows replies as plain text, never as HTML", async () => {
    const { ai } = await openChat();
    ai.next(parsed({ intent: "chitchat", reply: '<img src=x onerror="alert(1)"><script>alert(2)</script> **bold**' }));
    await say("<b>hello</b>");
    expect(await within(log()).findByText(/\*\*bold\*\*/)).toBeInTheDocument();
    expect(log().querySelector("img, script, b")).toBeNull();
    expect(within(log()).getByText("<b>hello</b>")).toBeInTheDocument();
  });

  it("keeps line breaks in lists", async () => {
    const { ai } = await openChat();
    ai.next(parsed({ intent: "chitchat", reply: "line one\nline two" }));
    await say("hi");
    const bubble = (await within(log()).findByText(/line one/)) as HTMLElement;
    expect(bubble.className).toContain("whitespace-pre-line");
  });
});

describe("history", () => {
  it("shows earlier messages and the notes added by edits", async () => {
    const { services } = await openChat();
    await services.ledger.addMessage("user", "Chips 50");
    await services.ledger.addMessage("assistant", "Noted: chips.");
    const { expense } = await services.ledger.addExpense({ label: "tea", amountCents: 2000, categoryId: "food_dairy" });
    await services.ledger.updateExpense(expense.id, { amountCents: 2500 });
    expect(await within(log()).findByText("Chips 50")).toBeInTheDocument();
    expect(await within(log()).findByText(/Edited "tea": amount INR 20.00 → INR 25.00/)).toBeInTheDocument();
    const order = within(log()).getAllByText(/Chips 50|Noted: chips|Edited "tea"/).map((el) => el.textContent);
    expect(order[0]).toBe("Chips 50");
  });
});

describe("when chat cannot be used", () => {
  it("without a key: the box is off, the reason is shown, and there are no examples", async () => {
    await openChat({ key: false });
    expect(screen.getByLabelText("Message")).toBeDisabled();
    expect(screen.getByText(/Chat needs your OpenAI key/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add it in Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("button", { name: "Chips 50" })).not.toBeInTheDocument();
  });

  it("with a locked key: shows a passphrase box, refuses a wrong passphrase, then opens", async () => {
    const view = await openChat();
    await view.services.settings.enableProtection("a good passphrase");
    view.services.settings.lock();
    view.unmount();
    await renderApp("/", { services: view.services });

    const form = await screen.findByRole("form", { name: "Unlock your key" });
    expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText("Passphrase"), "wrong one");
    await userEvent.click(within(form).getByRole("button", { name: "Unlock" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("not correct");

    await userEvent.clear(within(form).getByLabelText("Passphrase"));
    await userEvent.type(within(form).getByLabelText("Passphrase"), "a good passphrase");
    await userEvent.click(within(form).getByRole("button", { name: "Unlock" }));
    expect(await screen.findByLabelText("Message")).toBeEnabled();
  });

  it("offline: the box is off and says why", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    await openChat();
    expect(screen.getByLabelText("Message")).toBeDisabled();
    expect(screen.getByText(/Chat needs internet/)).toBeInTheDocument();
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    act(() => void fireEvent(window, new Event("online")));
    await waitFor(() => expect(screen.getByLabelText("Message")).toBeEnabled());
  });
});

describe("backup reminder", () => {
  it("appears once there is data and no backup, and goes after a backup", async () => {
    const { services } = await openChat();
    expect(screen.queryByText(/backup/i)).not.toBeInTheDocument();
    await services.ledger.addExpense({ label: "x", amountCents: 100, categoryId: "food_dairy" });
    expect(await screen.findByText(/You have not made a backup yet/)).toBeInTheDocument();
    await services.settings.setLastBackupAt(Date.now());
    await services.ledger.addExpense({ label: "y", amountCents: 100, categoryId: "food_dairy" }); // wakes the live query
    await waitFor(() => expect(screen.queryByText(/backup/i)).not.toBeInTheDocument());
  });
});
