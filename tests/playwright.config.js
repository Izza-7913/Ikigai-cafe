// Playwright config for Ikigai Café smoke tests.
// BASE_URL is set by the GitHub Actions workflow to the URL Azure just deployed
// (a PR's staging preview, or production after a merge).
const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: ".",
  timeout: 30_000,
  expect: { timeout: 7_000 },
  retries: 1, // one retry absorbs a cold-start hiccup on a freshly deployed preview
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "results.json" }]],
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:8080",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 10_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
