import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

async function openAdd() {
  const view = await renderApp("/add"); // note: no OpenAI key at all
  await screen.findByRole("heading", { name: "Add by hand" });
  await screen.findByLabelText("What was it for?");
  return view;
}
const expenseForm = () => within(screen.getByRole("region", { name: "Add an expense" }));
const incomeForm = () => within(screen.getByRole("region", { name: "Add money you received" }));

describe("add an expense by hand", () => {
  it("works with no key: saves, shows the new balance, and clears the form", async () => {
    const { services } = await openAdd();
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), "Tea");
    await userEvent.type(expenseForm().getByLabelText("Amount"), "20");
    await userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));

    expect(await expenseForm().findByText("Added tea INR 20.00. Balance: INR 4980.00.")).toBeInTheDocument();
    expect(expenseForm().getByLabelText("What was it for?")).toHaveValue("");
    expect(expenseForm().getByLabelText("Amount")).toHaveValue("");
    expect(expenseForm().getByLabelText("What was it for?")).toHaveFocus();
    expect((await services.ledger.listExpenses()).results[0]).toMatchObject({ rawLabel: "tea", amountCents: 2000, categoryId: "miscellaneous" });
    expect(await services.settings.getApiKey()).toBeNull();
  });

  it("uses the chosen category and date", async () => {
    const { services } = await openAdd();
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), "Lunch");
    await userEvent.type(expenseForm().getByLabelText("Amount"), "1,250.50");
    await userEvent.selectOptions(expenseForm().getByLabelText("Category"), "food_meals");
    fireEvent.change(expenseForm().getByLabelText("Date"), { target: { value: "2020-03-04" } });
    await userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));
    await expenseForm().findByText(/Added lunch/);
    expect((await services.ledger.listExpenses()).results[0]).toMatchObject({ amountCents: 125050, categoryId: "food_meals", spentAt: "2020-03-04" });
  });

  it("explains missing or wrong input and saves nothing", async () => {
    const { services } = await openAdd();
    const submit = () => userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));

    await submit();
    expect(await expenseForm().findByRole("alert")).toHaveTextContent("Enter what you spent it on");
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), "Tea");
    await submit();
    expect(expenseForm().getByRole("alert")).toHaveTextContent("Enter an amount above 0");
    for (const bad of ["abc", "0", "-5"]) {
      await userEvent.clear(expenseForm().getByLabelText("Amount"));
      await userEvent.type(expenseForm().getByLabelText("Amount"), bad);
      await submit();
      expect(expenseForm().getByRole("alert"), bad).toHaveTextContent("Enter an amount above 0");
    }
    await userEvent.clear(expenseForm().getByLabelText("Amount"));
    await userEvent.type(expenseForm().getByLabelText("Amount"), "20");
    fireEvent.change(expenseForm().getByLabelText("Date"), { target: { value: "2999-01-01" } });
    await submit();
    expect(await expenseForm().findByRole("alert")).toHaveTextContent("cannot be in the future");
    expect((await services.ledger.listExpenses()).count).toBe(0);
  });

  it("creates a new category from a typed name, and keeps it selected for the next one", async () => {
    const { services } = await openAdd();
    await userEvent.selectOptions(expenseForm().getByLabelText("Category"), "__new__");
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), "Fish food");
    await userEvent.type(expenseForm().getByLabelText("Amount"), "80");
    await userEvent.type(expenseForm().getByLabelText("New category name"), "Pet Care!");
    await userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));
    await expenseForm().findByText(/Added fish food/);

    expect((await services.ledger.listCategories()).map((c) => c.id)).toContain("pet_care");
    expect((await services.ledger.listExpenses()).results[0]!.categoryId).toBe("pet_care");
    expect(expenseForm().getByLabelText("Category")).toHaveValue("pet_care");
    expect(expenseForm().queryByLabelText("New category name")).not.toBeInTheDocument();
  });

  it("rejects a new category name that cannot be an id", async () => {
    await openAdd();
    await userEvent.selectOptions(expenseForm().getByLabelText("Category"), "__new__");
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), "x");
    await userEvent.type(expenseForm().getByLabelText("Amount"), "5");
    await userEvent.type(expenseForm().getByLabelText("New category name"), "123 !!");
    await userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));
    expect(await expenseForm().findByRole("alert")).toHaveTextContent("Name the new category");
  });

  it("writes odd text safely", async () => {
    const { services } = await openAdd();
    await userEvent.type(expenseForm().getByLabelText("What was it for?"), '<img src=x onerror="alert(1)">');
    await userEvent.type(expenseForm().getByLabelText("Amount"), "5");
    await userEvent.click(expenseForm().getByRole("button", { name: "Add expense" }));
    await expenseForm().findByText(/Added/);
    expect(document.querySelector("img")).toBeNull();
    expect((await services.ledger.listExpenses()).results[0]!.rawLabel).toContain("<img");
  });
});

describe("add money by hand", () => {
  it("adds it and shows the new balance", async () => {
    const { services } = await openAdd();
    await userEvent.type(incomeForm().getByLabelText("From (optional)"), "Salary");
    await userEvent.type(incomeForm().getByLabelText("Amount received"), "25000");
    await userEvent.click(incomeForm().getByRole("button", { name: "Add money" }));
    expect(await incomeForm().findByText("Added INR 25000.00. Balance: INR 30000.00.")).toBeInTheDocument();
    expect(await services.ledger.getBalanceCents()).toBe(3000000);
    expect((await services.ledger.checkIntegrity()).ok).toBe(true);
  });

  it("explains bad amounts and a future date", async () => {
    const { services } = await openAdd();
    await userEvent.click(incomeForm().getByRole("button", { name: "Add money" }));
    expect(await incomeForm().findByRole("alert")).toHaveTextContent("Enter an amount above 0");
    await userEvent.type(incomeForm().getByLabelText("Amount received"), "50");
    fireEvent.change(incomeForm().getByLabelText("Date received"), { target: { value: "2999-01-01" } });
    await userEvent.click(incomeForm().getByRole("button", { name: "Add money" }));
    await waitFor(() => expect(incomeForm().getByRole("alert")).toHaveTextContent("cannot be in the future"));
    expect(await services.ledger.getBalanceCents()).toBe(500000);
  });
});
