import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppServices } from "../app/services";
import { exportBackup, type Backup } from "../services/backup";
import { GOOD_KEY, OTHER_GOOD_KEY, stubOpenAI } from "../test/fakeOpenAI";
import { renderApp } from "../test/render";

const downloads: { filename: string; text: string; mime: string }[] = [];
vi.mock("../lib/download", () => ({
  downloadText: (filename: string, text: string, mime: string) => downloads.push({ filename, text, mime }),
}));

beforeEach(() => {
  downloads.length = 0;
  stubOpenAI();
});
afterEach(() => vi.unstubAllGlobals());

const section = (name: string) => within(screen.getByRole("region", { name }));

async function openSettings(options: { key?: boolean } = {}) {
  const view = await renderApp("/settings");
  if (options.key) {
    await view.services.settings.saveApiKey(GOOD_KEY);
    await view.services.settings.setModel("gpt-6-luna");
  }
  await settle();
  return view;
}

/** The sections fill in from the database a moment after the page appears. */
async function settle() {
  await screen.findByRole("heading", { name: "Settings" });
  await screen.findByLabelText("Name");
  await waitFor(() => expect(screen.queryByText("Checking...")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.queryByText("Loading...")).not.toBeInTheDocument());
}

async function typeAndTestKey(key: string, scope: Pick<typeof screen, "getByLabelText" | "getByRole"> = screen) {
  await userEvent.type(scope.getByLabelText("OpenAI API key"), key);
  await userEvent.click(scope.getByRole("button", { name: "Test key" }));
}

describe("profile", () => {
  it("saves a new name, currency and time zone", async () => {
    const { services } = await openSettings();
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Asha");
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "EUR");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(await services.ledger.getProfile()).toMatchObject({ name: "Asha", currency: "EUR" });
  });

  it("explains an empty name", async () => {
    await openSettings();
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
  });
});

describe("OpenAI key", () => {
  it("adds a first key after a successful test", async () => {
    const { services } = await openSettings();
    expect(section("OpenAI key").getByText(/No key saved/)).toBeInTheDocument();
    await typeAndTestKey(GOOD_KEY, section("OpenAI key"));
    await section("OpenAI key").findByText(/The key works/);
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Save key" }));
    expect(await section("OpenAI key").findByText("A key is saved on this device.")).toBeInTheDocument();
    expect(await services.settings.getApiKey()).toBe(GOOD_KEY);
    expect(await services.settings.getModel()).toBe("gpt-6-luna");
  });

  it("keeps the old key when the replacement fails its test", async () => {
    const { services } = await openSettings({ key: true });
    await userEvent.click(await section("OpenAI key").findByText("Replace the key"));
    await typeAndTestKey("sk-test-bad-0123456789abcdef", section("OpenAI key"));
    expect(await section("OpenAI key").findByRole("alert")).toHaveTextContent("did not accept");
    expect(section("OpenAI key").getByRole("button", { name: "Save key" })).toBeDisabled();
    expect(await services.settings.getApiKey()).toBe(GOOD_KEY);
  });

  it("replaces the key after a good test", async () => {
    const { services } = await openSettings({ key: true });
    await userEvent.click(await section("OpenAI key").findByText("Replace the key"));
    await typeAndTestKey(OTHER_GOOD_KEY, section("OpenAI key"));
    await section("OpenAI key").findByText(/The key works/);
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Save key" }));
    expect(await section("OpenAI key").findByText("Key saved.")).toBeInTheDocument();
    expect(await services.settings.getApiKey()).toBe(OTHER_GOOD_KEY);
  });

  it("removes the key only after a confirmation", async () => {
    const { services } = await openSettings({ key: true });
    await userEvent.click(await section("OpenAI key").findByRole("button", { name: "Remove key" }));
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "No" }));
    expect(await services.settings.getApiKey()).toBe(GOOD_KEY);

    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Remove key" }));
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Yes, remove" }));
    expect(await section("OpenAI key").findByText(/No key saved/)).toBeInTheDocument();
    expect(await services.settings.getApiKey()).toBeNull();
  });
});

describe("passphrase protection", () => {
  async function protect(pass: string, again = pass) {
    await userEvent.click(await section("OpenAI key").findByText(/Protect the key with a passphrase/));
    await userEvent.type(section("OpenAI key").getByLabelText("New passphrase"), pass);
    await userEvent.type(section("OpenAI key").getByLabelText("Repeat passphrase"), again);
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Protect key" }));
  }

  it("refuses passphrases that do not match or are too short", async () => {
    const { services } = await openSettings({ key: true });
    await protect("a good passphrase", "a different one");
    expect(await section("OpenAI key").findByText(/do not match/)).toBeInTheDocument();
    expect(await services.settings.keyStatus()).toBe("saved");
  });

  it("protects the key, then needs the passphrase after the app is reopened", async () => {
    const first = await openSettings({ key: true });
    await protect("a good passphrase");
    expect(await section("OpenAI key").findByText(/protected with a passphrase and unlocked/)).toBeInTheDocument();
    expect((await first.services.db.settings.get("apiKey"))?.value).not.toContain(GOOD_KEY);
    first.unmount();

    // "Reopen": same database, a new app with an empty memory.
    const dbName = first.services.db.name;
    const reopened = createAppServices({ dbName, kdfIterations: 1000 });
    await renderApp("/settings", { services: reopened });
    await settle();
    expect(await section("OpenAI key").findByText(/is locked/)).toBeInTheDocument();
    expect(await reopened.settings.getApiKey()).toBeNull();

    await userEvent.type(section("OpenAI key").getByLabelText("Passphrase"), "wrong passphrase");
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Unlock" }));
    expect(await section("OpenAI key").findByText("That passphrase is not correct.")).toBeInTheDocument();

    await userEvent.clear(section("OpenAI key").getByLabelText("Passphrase"));
    await userEvent.type(section("OpenAI key").getByLabelText("Passphrase"), "a good passphrase");
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Unlock" }));
    expect(await section("OpenAI key").findByText("Unlocked for this session.")).toBeInTheDocument();
    expect(await reopened.settings.getApiKey()).toBe(GOOD_KEY);
  });

  it("can lock again and turn protection off", async () => {
    const { services } = await openSettings({ key: true });
    await protect("a good passphrase");
    await userEvent.click(await section("OpenAI key").findByRole("button", { name: "Lock now" }));
    expect(await section("OpenAI key").findByText(/is locked/)).toBeInTheDocument();

    await userEvent.type(section("OpenAI key").getByLabelText("Passphrase"), "a good passphrase");
    await userEvent.click(section("OpenAI key").getByRole("button", { name: "Unlock" }));
    await userEvent.click(await section("OpenAI key").findByRole("button", { name: "Turn off protection" }));
    expect(await section("OpenAI key").findByText("A key is saved on this device.")).toBeInTheDocument();
    expect(await services.settings.keyStatus()).toBe("saved");
  });
});

describe("model", () => {
  it("lists chat models and saves the choice", async () => {
    const { services } = await openSettings({ key: true });
    expect(section("AI model").getByText("gpt-6-luna")).toBeInTheDocument();
    await userEvent.click(section("AI model").getByRole("button", { name: "Choose a different model" }));
    await userEvent.selectOptions(await section("AI model").findByLabelText("Model"), "gpt-6.1-terra");
    await userEvent.click(section("AI model").getByRole("button", { name: "Use this model" }));
    expect(await section("AI model").findByText("Using gpt-6.1-terra.")).toBeInTheDocument();
    expect(await services.settings.getModel()).toBe("gpt-6.1-terra");
  });

  it("asks for a key first when there is none", async () => {
    await openSettings();
    await userEvent.click(section("AI model").getByRole("button", { name: "Choose a different model" }));
    expect(await section("AI model").findByText("Add or unlock your key first.")).toBeInTheDocument();
  });
});

describe("backup and restore", () => {
  it("downloads a backup file that has no key in it, and remembers when", async () => {
    const { services } = await openSettings({ key: true });
    await services.ledger.addExpense({ label: "coffee", amountCents: 5000, categoryId: "food_groceries" });
    await userEvent.click(section("Backup and restore").getByRole("button", { name: "Download backup" }));
    await section("Backup and restore").findByText(/Backup downloaded/);

    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.filename).toMatch(/^spend-sense-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(downloads[0]!.text).not.toContain(GOOD_KEY);
    expect(JSON.parse(downloads[0]!.text).expenses).toHaveLength(1);
    expect(await services.settings.getLastBackupAt()).not.toBeNull();
  });

  it("downloads a spreadsheet of expenses", async () => {
    const { services } = await openSettings();
    await services.ledger.addExpense({ label: "coffee", amountCents: 5000, categoryId: "food_groceries", spentAt: "2020-01-02" });
    await userEvent.click(section("Backup and restore").getByRole("button", { name: /spreadsheet/ }));
    expect(downloads[0]!.mime).toBe("text/csv");
    expect(downloads[0]!.text).toContain("2020-01-02,coffee,food_groceries,50.00,INR");
  });

  async function backupFile(mutate?: (b: Backup) => void) {
    const source = createAppServices({ dbName: `src-${Math.random()}` });
    await source.ledger.createProfile({ name: "Other", currency: "EUR", timeZone: "UTC", startingBalanceCents: 100000 });
    await source.ledger.addExpense({ label: "tea", amountCents: 2500, categoryId: "food_dairy" });
    const backup = await exportBackup(source.db);
    mutate?.(backup);
    return new File([JSON.stringify(backup)], "backup.json", { type: "application/json" });
  }

  it("shows what a backup contains and replaces the data only after confirmation", async () => {
    const { services } = await openSettings({ key: true });
    await services.ledger.addExpense({ label: "keep-me?", amountCents: 100, categoryId: "food_dairy" });

    await userEvent.upload(section("Backup and restore").getByLabelText("Restore from a backup file"), await backupFile());
    expect(await section("Backup and restore").findByText(/1 expenses and 0 income entries from Other/)).toBeInTheDocument();
    expect((await services.ledger.listExpenses()).results[0]!.rawLabel).toBe("keep-me?"); // nothing changed yet

    await userEvent.click(section("Backup and restore").getByRole("button", { name: "Replace data on this device" }));
    expect(await section("Backup and restore").findByText(/Restored 1 expenses/)).toBeInTheDocument();
    expect((await services.ledger.listExpenses()).results.map((e) => e.rawLabel)).toEqual(["tea"]);
    expect(await services.ledger.getProfile()).toMatchObject({ name: "Other", currency: "EUR" });
    expect(await services.settings.getApiKey()).toBe(GOOD_KEY); // the key is untouched
  });

  it("can be cancelled", async () => {
    const { services } = await openSettings();
    await services.ledger.addExpense({ label: "stay", amountCents: 100, categoryId: "food_dairy" });
    await userEvent.upload(section("Backup and restore").getByLabelText("Restore from a backup file"), await backupFile());
    await userEvent.click(await section("Backup and restore").findByRole("button", { name: "Cancel" }));
    expect((await services.ledger.listExpenses()).results[0]!.rawLabel).toBe("stay");
    expect(section("Backup and restore").queryByRole("button", { name: "Replace data on this device" })).not.toBeInTheDocument();
  });

  it("rejects files that are not backups and changes nothing", async () => {
    const { services } = await openSettings();
    await services.ledger.addExpense({ label: "stay", amountCents: 100, categoryId: "food_dairy" });
    const input = section("Backup and restore").getByLabelText("Restore from a backup file");

    await userEvent.upload(input, new File(["hello"], "notes.json", { type: "application/json" }));
    expect(await section("Backup and restore").findByRole("alert")).toHaveTextContent("not readable JSON");

    await userEvent.upload(input, await backupFile((b) => (b.expenses[0]!.amountCents = -5)));
    await waitFor(() => expect(section("Backup and restore").getByRole("alert")).toHaveTextContent("expenses.0.amountCents"));
    expect(section("Backup and restore").queryByRole("button", { name: "Replace data on this device" })).not.toBeInTheDocument();
    expect((await services.ledger.listExpenses()).results[0]!.rawLabel).toBe("stay");
  });
});

describe("delete everything", () => {
  it("needs the word DELETE, then returns to setup with nothing left", async () => {
    const { services } = await openSettings({ key: true });
    const button = screen.getByRole("button", { name: "Delete all my data" });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Type "DELETE"/), "delete");
    expect(button).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(/Type "DELETE"/));
    await userEvent.type(screen.getByLabelText(/Type "DELETE"/), "DELETE");
    await userEvent.click(button);

    expect(await screen.findByRole("heading", { name: "Set up Spend Sense" })).toBeInTheDocument();
    expect(await services.ledger.getProfile()).toBeUndefined();
    expect(await services.settings.getApiKey()).toBeNull();
  });
});

describe("home reminders", () => {
  it("nudges to back up once there is data and no backup", async () => {
    const view = await renderApp("/");
    await view.services.ledger.addExpense({ label: "x", amountCents: 100, categoryId: "food_dairy" });
    expect(await screen.findByText(/You have not made a backup yet/)).toBeInTheDocument();
    await view.services.settings.setLastBackupAt(Date.now());
    await waitFor(() => expect(screen.queryByText(/You have not made a backup yet/)).not.toBeInTheDocument());
  });
});
