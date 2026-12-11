import { defineConfig } from "@playwright/test";

const isCI = Boolean(process.env["CI"]);

// Smoke test of the packaged desktop app that DESKTOP_APP_DIR names, for the platform in
// DESKTOP_PLATFORM (see src/platform.ts). The suite starts the app itself and attaches to its
// window over the DevTools protocol, so it needs no browser of Playwright's own.
export default defineConfig({
  testDir: "./tests",
  outputDir: "test-results",
  // One app at a time: the tests share it, in file order.
  workers: 1,
  fullyParallel: false,
  // A smoke test that passes only on a retry has found something.
  retries: 0,
  forbidOnly: isCI,
  timeout: 90_000,
  // Every failed start of the app can take a minute or two; this bounds a run that keeps failing.
  globalTimeout: 12 * 60_000,
  expect: { timeout: 15_000 },
  reporter: isCI
    ? [["github"], ["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
});
