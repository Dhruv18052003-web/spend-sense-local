import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

async function openExpenses(seed: (ledger: Awaited<ReturnType<typeof renderApp>>["services"]["ledger"]) => Promise<void> = async () => {}) {
  const view = await renderApp("/expenses");
  await seed(view.services.ledger);
  await screen.findByRole("heading", { name: "Your expenses" });
  return view;
}
const add = (ledger: Awaited<ReturnType<typeof renderApp>>["services"]["ledger"], label: string, cents: number, over: { categoryId?: string; spentAt?: string } = {}) =>
  ledger.addExpense({ label, amountCents: cents, categoryId: over.categoryId ?? "food_dairy", spentAt: over.spentAt });
const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("the list", () => {
  it("explains an empty list and points to chat and Add", async () => {
    await openExpenses();
    expect(await screen.findByText(/No expenses yet/)).toBeInTheDocument();
    const page = within(screen.getByRole("region", { name: "Expenses" }));
    expect(page.getByRole("link", { name: "chat" })).toHaveAttribute("href", "/");
    expect(page.getByRole("link", { name: "Add" })).toHaveAttribute("href", "/add");
  });

  it("lists expenses newest first with amount, date and category", async () => {
    await openExpenses(async (l) => {
      await add(l, "older", 1000, { spentAt: "2020-01-01" });
      await add(l, "newer", 2550, { categoryId: "food_meals", spentAt: "2020-02-01" });
    });
    expect(await screen.findByText("2 in total")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toContain("newer");
    expect(items[0]).toContain("INR 25.50");
    expect(items[0]).toContain("2020-02-01 · food_meals");
    expect(items[1]).toContain("older");
  });

  it("shows more when there are many", async () => {
    await openExpenses(async (l) => {
      for (let i = 0; i < 55; i++) await add(l, `item${i}`, 100);
    });
    expect(await screen.findByText("55 in total")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show more (5 left)" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(55));
    expect(screen.queryByRole("button", { name: /Show more/ })).not.toBeInTheDocument();
  });
});

describe("editing", () => {
  it("changes the amount, fixes the balance, and leaves a note in the chat history", async () => {
    const { services } = await openExpenses(async (l) => void (await add(l, "coffee", 5000)));
    await userEvent.click(await screen.findByRole("button", { name: "Edit coffee" }));
    const form = screen.getByRole("form", { name: "Edit coffee" });
    await userEvent.clear(within(form).getByLabelText("Amount"));
    await userEvent.type(within(form).getByLabelText("Amount"), "60");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("INR 60.00")).toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(await services.ledger.getBalanceCents()).toBe(500000 - 6000);
    const notes = (await services.ledger.listMessages()).map((m) => m.content);
    expect(notes).toEqual(['Edited "coffee": amount INR 50.00 → INR 60.00. Balance: INR 4940.00.']);
  });

  it("changes item, date and category together", async () => {
    const { services } = await openExpenses(async (l) => void (await add(l, "coffee", 5000, { spentAt: "2020-01-02" })));
    await userEvent.click(await screen.findByRole("button", { name: "Edit coffee" }));
    const form = screen.getByRole("form", { name: "Edit coffee" });
    await userEvent.clear(within(form).getByLabelText("Item"));
    await userEvent.type(within(form).getByLabelText("Item"), "Latte");
    fireEvent.change(within(form).getByLabelText("Date"), { target: { value: "2020-01-01" } });
    await userEvent.selectOptions(within(form).getByLabelText("Category"), "food_meals");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("latte")).toBeInTheDocument();
    expect(screen.getByText("2020-01-01 · food_meals")).toBeInTheDocument();
    expect(await services.ledger.getBalanceCents()).toBe(495000); // amount unchanged
  });

  it("explains a bad amount and a future date, and changes nothing", async () => {
    const { services } = await openExpenses(async (l) => void (await add(l, "coffee", 5000)));
    await userEvent.click(await screen.findByRole("button", { name: "Edit coffee" }));
    const form = screen.getByRole("form", { name: "Edit coffee" });

    await userEvent.clear(within(form).getByLabelText("Amount"));
    await userEvent.type(within(form).getByLabelText("Amount"), "abc");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Enter an amount above 0");

    await userEvent.clear(within(form).getByLabelText("Amount"));
    await userEvent.type(within(form).getByLabelText("Amount"), "50");
    fireEvent.change(within(form).getByLabelText("Date"), { target: { value: "2999-01-01" } });
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("cannot be in the future");
    expect(await services.ledger.getBalanceCents()).toBe(495000);
    expect(await services.ledger.listMessages()).toEqual([]);
  });

  it("closes quietly and makes no note when nothing was changed, or when cancelled", async () => {
    const { services } = await openExpenses(async (l) => void (await add(l, "coffee", 5000)));
    await userEvent.click(await screen.findByRole("button", { name: "Edit coffee" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Edit coffee" }));
    await userEvent.clear(screen.getByLabelText("Amount"));
    await userEvent.type(screen.getByLabelText("Amount"), "99");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("INR 50.00")).toBeInTheDocument();
    expect(await services.ledger.listMessages()).toEqual([]);
  });

  it("reopens with the current values, not the abandoned ones", async () => {
    await openExpenses(async (l) => void (await add(l, "coffee", 5000)));
    await userEvent.click(await screen.findByRole("button", { name: "Edit coffee" }));
    await userEvent.clear(screen.getByLabelText("Amount"));
    await userEvent.type(screen.getByLabelText("Amount"), "99");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit coffee" }));
    expect(screen.getByLabelText("Amount")).toHaveValue("50.00");
  });
});

describe("deleting", () => {
  it("asks first, then removes the expense, returns the money, and notes it", async () => {
    const { services } = await openExpenses(async (l) => {
      await add(l, "coffee", 5000);
      await add(l, "tea", 2000);
    });
    await userEvent.click(await screen.findByRole("button", { name: "Delete coffee" }));
    expect(within(row("coffee")).getByText("Delete?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "No" }));
    expect(screen.getByText("coffee")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Delete coffee" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete coffee" }));
    await waitFor(() => expect(screen.queryByText("coffee")).not.toBeInTheDocument());
    expect(screen.getByText("1 in total")).toBeInTheDocument();
    expect(await services.ledger.getBalanceCents()).toBe(500000 - 2000);
    expect((await services.ledger.listMessages())[0]?.content).toBe('Deleted "coffee" (INR 50.00). Balance: INR 4980.00.');
  });
});
