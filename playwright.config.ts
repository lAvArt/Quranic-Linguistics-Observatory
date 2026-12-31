import { defineConfig, devices } from "@playwright/test";

// Lets several checkouts run their suites side by side.
const PORT = process.env.PW_PORT ?? "3000";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
  },
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/en`,
    reuseExistingServer: true,
    timeout: 240_000,
  },
  projects: [
    {
      name: "chromium",
      // PW_CHANNEL lets a dev machine fall back to a system browser
      // (e.g. msedge) when the Playwright browser download is unavailable;
      // unset (CI, normal runs) keeps the bundled Chromium.
      // PW_ARGS passes flags on, such as --use-angle=gl for a real graphics card.
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL || undefined, launchOptions: { args: process.env.PW_ARGS?.split(" ") } },
    },
    {
      name: "mobile-safari",
      use: { ...devices["iPhone 14"] },
    },
  ],
});
