import { expect, test } from "@playwright/test";
import { completeSetup, mockOpenAI } from "./helpers";

test.describe("production build", () => {
  test("loads with no console errors or CSP violations", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(String(e)));

    await page.goto("./");
    // A brand new visitor starts at setup.
    await expect(page.getByRole("heading", { name: "Spend Sense Local" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Set up Spend Sense" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("ships the strict Content Security Policy", async ({ request }) => {
    const html = await (await request.get("./")).text();
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'self' https://api.openai.com");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
  });

  test("blocks requests to any site other than OpenAI", async ({ page }) => {
    await page.goto("./");
    const result = await page.evaluate(async () => {
      try {
        await fetch("https://example.com/", { mode: "no-cors" });
        return "allowed";
      } catch {
        return "blocked";
      }
    });
    expect(result).toBe("blocked");
  });

  test("hash links work and survive a refresh", async ({ page }) => {
    await mockOpenAI(page);
    await completeSetup(page, { key: null });
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  });

  test("is installable: manifest and icons are served", async ({ page, request }) => {
    await page.goto("./");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const manifest = await (await request.get(new URL(href!, page.url()).toString())).json();
    expect(manifest).toMatchObject({ name: "Spend Sense Local", display: "standalone" });
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons) {
      const res = await request.get(new URL(icon.src, new URL(href!, page.url())).toString());
      expect(res.ok(), icon.src).toBe(true);
    }
  });

  test("opens again with no network once it has been loaded", async ({ page, context }) => {
    await page.goto("./");
    await page.evaluate(() => navigator.serviceWorker.ready);
    // The page must be controlled by the service worker before going offline.
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Spend Sense Local" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Offline");
  });
});
