import { defineConfig } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    // The production build is served under the same path GitHub Pages uses.
    baseURL: `http://localhost:${PORT}/spend-sense-local/`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "npm run build && npm run preview",
    url: `http://localhost:${PORT}/spend-sense-local/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
