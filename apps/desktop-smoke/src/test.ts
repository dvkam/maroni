import { join } from "node:path";

import { test as base } from "@playwright/test";

import { DesktopApp } from "./app";
import { appLocationFromEnv } from "./platform";

export { expect } from "@playwright/test";

/**
 * Playwright's `test` with the packaged app started once per worker. When a test fails, Playwright
 * replaces the worker, so the tests after it get a freshly started app with a new profile.
 *
 * Every test is watched by an automatic fixture: it fails the test when the page threw an uncaught
 * error, a renderer crashed, a request got a response from outside the app, or the main process
 * exited; and on failure it attaches a screenshot, the page's console, the main process's log and
 * the app's own output.
 */
export const test = base.extend<{ watch: void }, { desktop: DesktopApp }>({
  desktop: [
    async ({ playwright }, use, workerInfo) => {
      // The app's output and main-process log end up next to the test results, for CI to upload.
      const keepIn = join(workerInfo.project.outputDir, `app-worker-${workerInfo.workerIndex}`);
      const app = await DesktopApp.launch(appLocationFromEnv(), playwright.chromium, keepIn);
      // Playwright returns from use() once the worker's tests are done, failed ones included.
      await use(app);
      await app.stop(keepIn);
    },
    { scope: "worker", timeout: 180_000 },
  ],
  watch: [
    async ({ desktop }, use, testInfo) => {
      await use();
      // Includes what happened between attaching to the app and the worker's first test.
      const { problems, console: consoleLines } = desktop.report();
      await testInfo.attach("network.json", {
        body: JSON.stringify(
          {
            proxy: desktop.proxy.attempts(),
            fromPage: desktop.externalRequests(),
            leaked: desktop.leakedRequests(),
          },
          null,
          2
        ),
        contentType: "application/json",
      });
      if (testInfo.status !== testInfo.expectedStatus || problems.length > 0) {
        const screenshot = await desktop.page.screenshot().catch(() => undefined);
        if (screenshot !== undefined) {
          await testInfo.attach("window.png", { body: screenshot, contentType: "image/png" });
        }
        await testInfo.attach("page-console.txt", {
          body: consoleLines.join("\n"),
          contentType: "text/plain",
        });
        await testInfo.attach("main-process.log", {
          body: desktop.mainLog(),
          contentType: "text/plain",
        });
        await testInfo.attach("app-output.txt", {
          body: desktop.output(),
          contentType: "text/plain",
        });
      }
      if (problems.length > 0) {
        throw new Error(`The app did what the smoke test does not allow:\n${problems.join("\n")}`);
      }
    },
    { auto: true },
  ],
});
