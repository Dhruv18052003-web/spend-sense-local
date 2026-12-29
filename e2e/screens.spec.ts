import { test, type Page } from "@playwright/test";
import { completeSetup, mockOpenAI } from "./helpers";

/**
 * Not a real test: it takes the pictures used in the README.
 *   SCREENSHOTS=1 npx playwright test e2e/screens.spec.ts
 */
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to take screenshots");

const send = async (page: Page, text: string) => {
  await page.getByLabel("Message").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("log").getByText(/./).last().waitFor();
  await page.waitForTimeout(250);
};

for (const [name, size] of [["desktop", { width: 1100, height: 900 }], ["phone", { width: 390, height: 800 }]] as const) {
  test(`screens: ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockOpenAI(page);
    await completeSetup(page);
    await send(page, "Biscuits 35");
    await send(page, "kal auto 120");
    await send(page, "Salary aayi 25000");
    await send(page, "mera balance kitna hai?");
    const shot = async (file: string) => {
      await page.waitForTimeout(450); // let the menu finish its colour change
      return page.screenshot({ path: `docs/screenshots/${file}-${name}.png`, fullPage: true });
    };

    await shot("chat");
    await page.getByRole("link", { name: "Expenses", exact: true }).click();
    await page.getByRole("button", { name: "Edit biscuits" }).click();
    await shot("expenses");
    await page.getByRole("link", { name: "Add", exact: true }).click();
    await page.getByLabel("What was it for?").fill("Tea");
    await page.getByLabel("Amount", { exact: true }).first().fill("20");
    await page.getByRole("button", { name: "Add expense" }).click();
    await page.getByText(/^Added tea/).waitFor();
    await shot("add");
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).waitFor();
    await shot("settings");
  });
}
