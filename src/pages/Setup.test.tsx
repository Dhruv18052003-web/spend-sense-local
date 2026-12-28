import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOD_KEY, stubOpenAI } from "../test/fakeOpenAI";
import { renderApp } from "../test/render";

beforeEach(() => stubOpenAI());
afterEach(() => vi.unstubAllGlobals());

async function fillStepOne(name = "Dhruv", amount = "5000") {
  await userEvent.type(await screen.findByLabelText("Your name"), name);
  await userEvent.type(screen.getByLabelText("Amount to track"), amount);
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}

describe("first-run setup", () => {
  it("asks for the details first and explains what is wrong", async () => {
    await renderApp("/", { profile: false });
    await userEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your name");

    await userEvent.type(screen.getByLabelText("Your name"), "Dhruv");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the amount");

    await userEvent.type(screen.getByLabelText("Amount to track"), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the amount");
  });

  it("completes with a tested key: profile, key and default model are saved", async () => {
    const { services } = await renderApp("/", { profile: false });
    await fillStepOne("Dhruv", "5000");

    expect(await screen.findByText(/Step 2 of 2/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save and finish" })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("OpenAI API key"), GOOD_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    expect(await screen.findByText(/The key works/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save and finish" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Dhruv" })).toBeInTheDocument();

    expect(await services.settings.getApiKey()).toBe(GOOD_KEY);
    expect(await services.settings.getModel()).toBe("gpt-6-luna");
    expect(await services.ledger.getBalanceCents()).toBe(500000);
    expect(screen.queryByText(/Chat needs your OpenAI key/)).not.toBeInTheDocument();
  });

  it("lets the user pick a model and offers only chat models", async () => {
    const { services } = await renderApp("/", { profile: false });
    await fillStepOne();
    await userEvent.type(await screen.findByLabelText("OpenAI API key"), GOOD_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    const select = await screen.findByLabelText("Model");
    const options = Array.from((select as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["gpt-4o", "gpt-4o-mini", "gpt-6-luna", "gpt-6.1-terra"]);
    await userEvent.selectOptions(select, "gpt-6.1-terra");
    await userEvent.click(screen.getByRole("button", { name: "Save and finish" }));
    await screen.findByRole("heading", { name: /Welcome/ });
    expect(await services.settings.getModel()).toBe("gpt-6.1-terra");
  });

  it("will not save a key that failed the test, and says why", async () => {
    const { services } = await renderApp("/", { profile: false });
    await fillStepOne();
    await userEvent.type(await screen.findByLabelText("OpenAI API key"), "sk-test-wrong-0123456789abcdef");
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not accept this key");
    expect(screen.getByRole("button", { name: "Save and finish" })).toBeDisabled();
    expect(await services.ledger.getProfile()).toBeUndefined();
  });

  it("asks again to test if the key is edited after a good test", async () => {
    await renderApp("/", { profile: false });
    await fillStepOne();
    const input = await screen.findByLabelText("OpenAI API key");
    await userEvent.type(input, GOOD_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    await screen.findByText(/The key works/);
    expect(screen.getByRole("button", { name: "Save and finish" })).toBeEnabled();
    await userEvent.type(input, "x");
    expect(screen.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  });

  it("rejects a pasted key with spaces before calling OpenAI", async () => {
    const fetchMock = stubOpenAI();
    await renderApp("/", { profile: false });
    await fillStepOne();
    await userEvent.type(await screen.findByLabelText("OpenAI API key"), `${GOOD_KEY} and more`);
    await userEvent.click(screen.getByRole("button", { name: "Test key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("does not look like a full API key");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("can be skipped, and the home page then points to Settings", async () => {
    const { services } = await renderApp("/", { profile: false });
    await fillStepOne("Asha", "0");
    await userEvent.click(await screen.findByRole("button", { name: "Skip for now" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Asha" })).toBeInTheDocument();
    expect(await services.settings.getApiKey()).toBeNull();
    expect(await services.ledger.getBalanceCents()).toBe(0); // starting from nothing is allowed
    expect(screen.getByText(/Chat needs your OpenAI key/)).toBeInTheDocument();
  });

  it("can go back to change the details", async () => {
    await renderApp("/", { profile: false });
    await fillStepOne("Dhruv", "100");
    await userEvent.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByLabelText("Your name")).toHaveValue("Dhruv");
    await waitFor(() => expect(screen.getByLabelText("Amount to track")).toHaveValue("100"));
  });

  it("shows the key as hidden until asked", async () => {
    await renderApp("/", { profile: false });
    await fillStepOne();
    const input = await screen.findByLabelText("OpenAI API key");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(input).toHaveAttribute("type", "text");
  });
});
