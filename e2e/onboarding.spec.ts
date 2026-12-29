import { expect, test } from "@playwright/test";
import { completeSetup, KEY, mockOpenAI, watch } from "./helpers";

test.describe("onboarding in a real browser", () => {
  test("a new visitor is guided through setup, and the app remembers them", async ({ page }) => {
    await mockOpenAI(page);
    const { problems, origins } = watch(page);

    await page.goto("./");
    await expect(page).toHaveURL(/#\/setup$/);
    await completeSetup(page);
    await expect(page.getByText("INR 5000.00")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Welcome, Dhruv" })).toBeVisible();
    await page.goto("#/setup");
    await expect(page.getByRole("heading", { name: "Welcome, Dhruv" })).toBeVisible(); // setup is not shown twice

    // The key is on the device, but not in the places any script on the page could casually read.
    const leaked = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie + location.href);
    expect(leaked).not.toContain(KEY);

    expect(problems).toEqual([]);
    expect([...origins].filter((o) => !o.startsWith("http://localhost")).sort()).toEqual(["https://api.openai.com"]);
  });

  test("a wrong key is refused with a clear message", async ({ page }) => {
    await mockOpenAI(page);
    await page.goto("./");
    await page.getByLabel("Your name").fill("Dhruv");
    await page.getByLabel("Amount to track").fill("100");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("OpenAI API key").fill("sk-test-wrong-0123456789abcdef");
    await page.getByRole("button", { name: "Test key" }).click();
    await expect(page.getByRole("alert")).toContainText("did not accept this key");
    await expect(page.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  });

  test("the app files are saved on the device for offline use (every browser)", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const saved = await page.evaluate(async () => {
      const scope = new URL("./", location.href).href;
      const hit = async (path: string) => !!(await caches.match(new URL(path, scope).href, { ignoreSearch: true })); // saved files carry a version suffix
      return { shell: await hit("index.html"), manifest: await hit("manifest.webmanifest"), icon: await hit("icon-192.png") };
    });
    expect(saved).toEqual({ shell: true, manifest: true, icon: true });
  });

  test("works offline once set up", async ({ page, context, browserName }) => {
    // Playwright cannot simulate "offline" for installed apps in Firefox or WebKit. The test above covers those.
    test.skip(browserName !== "chromium", "offline simulation is only reliable in Chromium");
    await mockOpenAI(page);
    await completeSetup(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Welcome, Dhruv" })).toBeVisible();
    await expect(page.getByText("INR 5000.00")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Offline" })).toBeVisible();
  });

  test("a passphrase-protected key is locked after a reload and opens with the passphrase", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page);
    await page.getByRole("link", { name: "Settings" }).click();
    const keySection = page.getByRole("region", { name: "OpenAI key" });
    await keySection.getByText(/Protect the key with a passphrase/).click();
    await keySection.getByLabel("New passphrase").fill("a good passphrase");
    await keySection.getByLabel("Repeat passphrase").fill("a good passphrase");
    await keySection.getByRole("button", { name: "Protect key" }).click();
    await expect(keySection.getByText(/unlocked for this session/)).toBeVisible();

    // The stored value must not contain the key.
    const stored = await page.evaluate(async () => {
      const open = indexedDB.open("spend-sense-local");
      const db: IDBDatabase = await new Promise((res, rej) => ((open.onsuccess = () => res(open.result)), (open.onerror = () => rej(open.error))));
      const row: { value: string } = await new Promise((res) => {
        const r = db.transaction("settings").objectStore("settings").get("apiKey");
        r.onsuccess = () => res(r.result);
      });
      return row.value;
    });
    expect(stored).not.toContain("sk-test");
    expect(stored).toContain("PBKDF2-SHA256");

    await page.reload();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(keySection.getByText(/is locked/)).toBeVisible();
    await keySection.getByLabel("Passphrase").fill("not it");
    await keySection.getByRole("button", { name: "Unlock" }).click();
    await expect(keySection.getByText("That passphrase is not correct.")).toBeVisible();
    await keySection.getByLabel("Passphrase").fill("a good passphrase");
    await keySection.getByRole("button", { name: "Unlock" }).click();
    await expect(keySection.getByText("Unlocked for this session.", { exact: true })).toBeVisible();
  });
});

test.describe("backup, restore and delete in a real browser", () => {
  const backup = {
    app: "spend-sense-local", version: 1, exportedAt: 1_767_000_000_000,
    profile: { name: "Asha", currency: "EUR", timeZone: "UTC", startingBalanceCents: 100000, createdAt: 1 },
    categories: [{ id: "food_meals", description: "Meals" }],
    expenses: [
      { rawLabel: "lunch", categoryId: "food_meals", amountCents: 1250, spentAt: "2026-12-01", createdAt: 2 },
      { rawLabel: "=HYPERLINK(\"http://evil\")", categoryId: "food_meals", amountCents: 500, spentAt: "2026-12-02", createdAt: 3 },
    ],
    income: [{ source: "pay", amountCents: 50000, receivedAt: "2026-12-03", createdAt: 4 }],
    messages: [],
  };

  test("restore a backup, download a new one, and wipe everything", async ({ page }) => {
    await mockOpenAI(page);
    const { problems } = watch(page);
    await completeSetup(page, { name: "Dhruv", amount: "1" });
    await page.getByRole("link", { name: "Settings" }).click();
    const section = page.getByRole("region", { name: "Backup and restore" });

    // Restore: preview first, nothing changes until confirmed.
    await section.getByLabel("Restore from a backup file").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await expect(section.getByText(/2 expenses and 1 income entries from Asha/)).toBeVisible();
    await section.getByRole("button", { name: "Replace data on this device" }).click();
    await expect(section.getByText(/Restored 2 expenses/)).toBeVisible();
    await expect(section.getByText(/EUR 1482\.50/)).toBeVisible(); // 1000.00 - 12.50 - 5.00 + 500.00

    // A damaged file is refused.
    await section.getByLabel("Restore from a backup file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{ nope") });
    await expect(section.getByRole("alert")).toContainText("not readable JSON");

    // Download a backup: a real file, with the same data and without the key.
    const [download] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Download backup" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^spend-sense-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await (await import("node:fs/promises")).readFile((await download.path())!, "utf8");
    const saved = JSON.parse(text);
    expect(saved.expenses).toHaveLength(2);
    expect(saved.profile.name).toBe("Asha");
    expect(text).not.toContain(KEY);

    // Spreadsheet export neutralises the formula.
    const [csv] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: /spreadsheet/ }).click()]);
    const csvText = await (await import("node:fs/promises")).readFile((await csv.path())!, "utf8");
    expect(csvText).toContain("2026-12-01,lunch,food_meals,12.50,EUR");
    expect(csvText).toContain("'=HYPERLINK");

    // The chat page remembers the backup, and nothing was logged as an error.
    await page.getByRole("link", { name: "Chat", exact: true }).click();
    await expect(page.getByText(/not made a backup yet/)).toHaveCount(0);
    expect(problems).toEqual([]);

    // Delete everything.
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByLabel(/Type "DELETE"/).fill("DELETE");
    await page.getByRole("button", { name: "Delete all my data" }).click();
    await expect(page.getByRole("heading", { name: "Set up Spend Sense" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Set up Spend Sense" })).toBeVisible();
  });
});
