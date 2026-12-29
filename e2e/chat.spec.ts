import { expect, test, type Page } from "@playwright/test";
import { completeSetup, mockOpenAI, watch } from "./helpers";

const send = async (page: Page, text: string) => {
  await page.getByLabel("Message").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
};
const log = (page: Page) => page.getByRole("log", { name: "Conversation" });

test.describe("chat in a real browser", () => {
  // Playwright's WebKit does not intercept requests from a page an installed-app worker controls, so these tests
  // (which pretend to be OpenAI) run without the worker. The worker itself is tested separately.
  test.use({ serviceWorkers: "block" });

  test("logs an expense, asks a follow-up, and a bare number completes it with no extra AI call", async ({ page }) => {
    const calls = await mockOpenAI(page);
    const { problems } = watch(page);
    await completeSetup(page);

    await send(page, "Biscuits 35");
    await expect(log(page).getByText("Noted: biscuits INR 35.00. Balance: INR 4965.00.")).toBeVisible();
    await expect(page.getByText("INR 4965.00").first()).toBeVisible();
    await expect(page.getByLabel("Message")).toHaveValue(""); // the box empties

    await send(page, "Bought coffee");
    await expect(log(page).getByText("How much did the coffee cost?")).toBeVisible();
    const parsedBefore = calls.parse;
    await send(page, "50");
    await expect(log(page).getByText("Noted: coffee INR 50.00. Balance: INR 4915.00.")).toBeVisible();
    expect(calls.parse).toBe(parsedBefore); // the follow-up needed no read call

    // Everything is still there after a reload.
    await page.reload();
    await expect(log(page).getByText("Noted: biscuits INR 35.00. Balance: INR 4965.00.")).toBeVisible();
    await expect(log(page).getByText("50", { exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("offers to install once the app has been used, and remembers 'Not now'", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    const announce = () =>
      page.evaluate(() => {
        // What Chrome sends when the app can be installed.
        const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
        e.prompt = async () => void ((window as unknown as { __installAsked: boolean }).__installAsked = true);
        e.userChoice = Promise.resolve({ outcome: "accepted" });
        window.dispatchEvent(e);
      });

    await announce();
    await expect(page.getByText(/Install Spend Sense/)).toHaveCount(0); // nothing used yet, so no nagging
    await send(page, "Biscuits 35");
    await expect(log(page).getByText(/Noted: biscuits/)).toBeVisible();
    await announce();
    await page.getByRole("button", { name: "Install" }).click();
    expect(await page.evaluate(() => (window as unknown as { __installAsked?: boolean }).__installAsked)).toBe(true);

    await announce();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByText(/Install Spend Sense/)).toHaveCount(0);
    await page.reload();
    await announce();
    await expect(log(page).getByText(/Noted: biscuits/)).toBeVisible();
    await expect(page.getByText(/Install Spend Sense/)).toHaveCount(0); // still hidden after a reload
  });

  test("answers questions and takes income", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await send(page, "Salary aayi 25000");
    await expect(log(page).getByText("Added INR 25000.00. Balance: INR 30000.00.")).toBeVisible();
    await send(page, "mera balance kitna hai?");
    await expect(log(page).getByText("Your balance is INR 30000.00.")).toBeVisible();
    await send(page, "Biscuits 35");
    await send(page, "food ka kharcha aaj");
    await expect(log(page).getByText("You spent INR 35.00 today.")).toBeVisible();
    await send(page, "Hii");
    await expect(log(page).getByText(/Hi! I can log your spending/)).toBeVisible();
  });

  test("shows a clear message when OpenAI is down, keeps the text, and saves nothing", async ({ page }) => {
    await mockOpenAI(page, { failChat: true });
    await completeSetup(page);
    await send(page, "Biscuits 35");
    await expect(page.getByRole("alert")).toContainText(/Something went wrong talking to OpenAI|too long|try again/i, { timeout: 15_000 });
    await expect(page.getByLabel("Message")).toHaveValue("Biscuits 35"); // ready to resend
    await expect(page.getByText("Balance INR 5000.00")).toBeVisible();
    await page.getByRole("link", { name: "Expenses", exact: true }).click();
    await expect(page.getByText(/No expenses yet/)).toBeVisible();
  });

  test("without a key chat is off, but adding by hand still works", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page, { key: null });
    await expect(page.getByLabel("Message")).toBeDisabled();
    await expect(page.getByText(/Chat needs your OpenAI key/)).toBeVisible();

    await page.getByRole("link", { name: "Add", exact: true }).click();
    await page.getByLabel("What was it for?").fill("Tea");
    await page.getByLabel("Amount", { exact: true }).first().fill("20");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByText("Added tea INR 20.00. Balance: INR 4980.00.")).toBeVisible();
  });

  test("a locked key shows an unlock box in the chat and works after the passphrase", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    const keySection = page.getByRole("region", { name: "OpenAI key" });
    await keySection.getByText(/Protect the key with a passphrase/).click();
    await keySection.getByLabel("New passphrase").fill("a good passphrase");
    await keySection.getByLabel("Repeat passphrase").fill("a good passphrase");
    await keySection.getByRole("button", { name: "Protect key" }).click();
    await expect(keySection.getByText(/unlocked for this session/)).toBeVisible();

    await page.reload(); // the key is locked again, and the app opens on Settings
    await page.getByRole("link", { name: "Chat", exact: true }).click();
    await expect(page.getByRole("form", { name: "Unlock your key" })).toBeVisible();
    await page.getByLabel("Passphrase").fill("wrong one");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("alert")).toContainText("not correct");
    await page.getByLabel("Passphrase").fill("a good passphrase");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByLabel("Message")).toBeEnabled();
    await send(page, "Biscuits 35");
    await expect(log(page).getByText("Noted: biscuits INR 35.00. Balance: INR 4965.00.")).toBeVisible();
  });
});

test.describe("expenses in a real browser", () => {
  test.use({ serviceWorkers: "block" });

  test("edit and delete keep the balance right and leave notes in the chat", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await send(page, "Biscuits 35");
    await expect(log(page).getByText(/Noted: biscuits/)).toBeVisible();
    await send(page, "kal auto 120");
    await expect(log(page).getByText(/Noted: auto INR 120.00/)).toBeVisible();

    await page.getByRole("link", { name: "Expenses", exact: true }).click();
    await expect(page.getByText("2 in total")).toBeVisible();

    // Edit the biscuits: 35 -> 40
    await page.getByRole("button", { name: "Edit biscuits" }).click();
    const form = page.getByRole("form", { name: "Edit biscuits" });
    await form.getByLabel("Amount").fill("40");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("INR 40.00")).toBeVisible();

    // A bad edit is explained and changes nothing.
    await page.getByRole("button", { name: "Edit biscuits" }).click();
    await page.getByRole("form", { name: "Edit biscuits" }).getByLabel("Amount").fill("abc");
    await page.getByRole("form", { name: "Edit biscuits" }).getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert")).toContainText("Enter an amount above 0");
    await page.getByRole("button", { name: "Cancel" }).click();

    // Delete the auto, after a confirmation.
    await page.getByRole("button", { name: "Delete auto" }).click();
    await page.getByRole("button", { name: "No" }).click();
    await expect(page.getByText("2 in total")).toBeVisible();
    await page.getByRole("button", { name: "Delete auto" }).click();
    await page.getByRole("button", { name: "Yes, delete auto" }).click();
    await expect(page.getByText("1 in total")).toBeVisible();

    // 5000 - 40 (biscuits after the edit); the auto was refunded.
    await page.getByRole("link", { name: "Chat", exact: true }).click();
    await expect(page.getByText("Balance INR 4960.00")).toBeVisible();
    await expect(log(page).getByText('Edited "biscuits": amount INR 35.00 → INR 40.00. Balance: INR 4840.00.')).toBeVisible();
    await expect(log(page).getByText('Deleted "auto" (INR 120.00). Balance: INR 4960.00.')).toBeVisible();
  });
});

test.describe("offline, with the installed-app worker on", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "offline simulation is only reliable in Chromium");

  test("manual entry works with no internet, and chat says it needs internet", async ({ page, context }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await context.setOffline(true);

    await expect(page.getByLabel("Message")).toBeDisabled();
    await expect(page.getByText(/Chat needs internet/)).toBeVisible();
    await page.getByRole("link", { name: "Add", exact: true }).click();
    await page.getByLabel("What was it for?").fill("Bus");
    await page.getByLabel("Amount", { exact: true }).first().fill("15.50");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByText("Added bus INR 15.50. Balance: INR 4984.50.")).toBeVisible();
    await page.getByRole("link", { name: "Expenses", exact: true }).click();
    await expect(page.getByText("bus", { exact: true })).toBeVisible();
  });
});
