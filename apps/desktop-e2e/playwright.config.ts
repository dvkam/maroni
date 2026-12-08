import { defineConfig } from "@playwright/test";

const isCI = Boolean(process.env["CI"]);
const executablePath =
  process.env["MARONI_CHROMIUM_EXECUTABLE"] ?? process.env["UMAMI_CHROMIUM_EXECUTABLE"];

export default defineConfig({
  testDir: "./src/specs",
  timeout: 180_000,
  expect: {
    timeout: 15_000,
  },
  retries: isCI ? 2 : 0,
  // locally the optimal number of parallel workers is 3
  // whilst on CI it's 2 because of limited resources
  workers: isCI ? 2 : 3,
  maxFailures: 1,
  outputDir: "test-results",
  reporter: isCI
    ? [["github"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 1024 },
    headless: !process.env["OPEN_BROWSER"],
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: "turbo preview --filter=@maroni/desktop",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !isCI,
  },
});
