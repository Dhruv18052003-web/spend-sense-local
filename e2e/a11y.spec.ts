import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { completeSetup, mockOpenAI } from "./helpers";

/**
 * Automated accessibility check on every screen (contrast, labels, roles, names).
 * It cannot replace trying the app with a screen reader, but it catches the common mistakes.
 */
test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "axe results are the same in every browser; run once");

/** Every problem found, kept until the end of the test so one run shows the whole list. */
const found: string[] = [];

async function scan(page: Page, where: string) {
  await page.waitForTimeout(450); // the menu fades between colours; measure after it settles
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const v of results.violations) {
    const details = v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} => ${(n.any[0]?.message ?? n.failureSummary ?? "").split("\n")[0]}`);
    found.push(`[${where}] ${v.id} (${v.impact}): ${v.help}\n      ${details.join("\n      ")}`);
  }
}

test.afterEach(() => {
  expect(found, `\n${found.join("\n")}\n`).toEqual([]);
});

test.beforeEach(() => {
  found.length = 0;
});

test("setup screens have no accessibility problems", async ({ page }) => {
  await mockOpenAI(page);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Set up Spend Sense" })).toBeVisible();
  await scan(page, "setup step 1");
  await page.getByLabel("Your name").fill("Dhruv");
  await page.getByLabel("Amount to track").fill("5000");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/Step 2 of 2/)).toBeVisible();
  await scan(page, "setup step 2");
});

test("every screen of the app has no accessibility problems", async ({ page }) => {
  await mockOpenAI(page);
  await completeSetup(page);

  const send = async (text: string) => {
    await page.getByLabel("Message").fill(text);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("log").getByText(text, { exact: true })).toBeVisible();
    await page.waitForTimeout(300);
  };
  await scan(page, "chat (empty)");
  await send("Biscuits 35");
  await send("Bought coffee");
  await page.waitForTimeout(500);
  await scan(page, "chat (with messages and a question)");

  await page.getByRole("link", { name: "Expenses", exact: true }).click();
  await expect(page.getByText("1 in total")).toBeVisible();
  await scan(page, "expenses");
  await page.getByRole("button", { name: "Edit biscuits" }).click();
  await scan(page, "expenses (editing)");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Delete biscuits" }).click();
  await scan(page, "expenses (confirming a delete)");

  await page.getByRole("link", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add by hand" })).toBeVisible();
  await page.getByLabel("Category").selectOption("__new__");
  await page.getByRole("button", { name: "Add expense" }).click(); // shows an error message too
  await scan(page, "add (with an error and the new-category box)");

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.waitForTimeout(400);
  await scan(page, "settings");

  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("article", { name: "Privacy" })).toBeVisible();
  await scan(page, "privacy");
});
