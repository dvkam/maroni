import { defineConfig, devices } from "@playwright/test";

import { APP_ORIGIN, APP_PORT } from "./src/origin";

const isCI = Boolean(process.env["CI"]);
// CI and local runs use the same pinned Chromium Headless Shell; see .github/workflows/web-flows.yaml.
const executablePath = process.env["MARONI_CHROMIUM_EXECUTABLE"];

// UI-flow regression tests of the built web app (apps/web/dist), in Chromium only. Every request
// that leaves the app's own origin is answered by the suite or fails the test (src/network.ts).
export default defineConfig({
  testDir: "./flows",
  outputDir: "test-results",
  fullyParallel: true,
  // Two browsers at a time on a hosted runner; locally Playwright uses half the cores.
  ...(isCI ? { workers: 2 } : {}),
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [["github"], ["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: APP_ORIGIN,
    locale: "en-US",
    timezoneId: "UTC",
    // Requests a service worker makes would bypass the routes of the network guard.
    serviceWorkers: "block",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
    ...(executablePath !== undefined ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: "web-chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node serve-dist.ts --root ../web/dist --config ../web/vercel.json --port ${APP_PORT}`,
    url: `${APP_ORIGIN}/`,
    // The server takes no time to start, and a server already on the port could be one without
    // the production headers (such as `vite preview`), so the suite always starts its own.
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
