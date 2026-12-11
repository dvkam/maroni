import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import { defineConfig } from "@playwright/test";

const isCI = Boolean(process.env["CI"]);
const executablePath = process.env["MARONI_CHROMIUM_EXECUTABLE"];

// Playwright launches Chromium with third-party storage partitioning turned off
// (microsoft/playwright#32230). Shipping Chrome has it on, and the testnet iframe relies on it to
// keep one site's stored login away from another, so the tests restore it. Playwright builds that
// switch from the `disabledFeatures` list of chromiumSwitches.ts, bundled into lib/coreBundle.js.
const playwrightDisabledFeatures = () => {
  const core = dirname(createRequire(import.meta.url).resolve("playwright-core/package.json"));
  const bundle = readFileSync(join(core, "lib/coreBundle.js"), "utf8");
  const list = /\n\s*disabledFeatures = \[([^\]]*)\]\.filter\(Boolean\);/.exec(bundle)?.[1];
  const features = list
    ?.split("\n")
    .map(line => line.trim())
    .filter(line => line !== "" && !line.startsWith("//"))
    .map(line => /^"(\w+)",?$/.exec(line)?.[1]);
  if (
    features === undefined ||
    features.includes(undefined) ||
    !features.includes("ThirdPartyStoragePartitioning")
  ) {
    throw new Error("Playwright no longer disables ThirdPartyStoragePartitioning; revisit this.");
  }
  return `--disable-features=${features.join(",")}`;
};
const disabledFeatures = playwrightDisabledFeatures();
const keptDisabledFeatures = disabledFeatures
  .split(",")
  .filter(feature => !feature.endsWith("ThirdPartyStoragePartitioning"))
  .join(",");

// Real-browser checks of the embed isolation: iframe sandbox, CSP, postMessage origins, storage
// partitioning and the OAuth redirect allowlist. jsdom enforces none of these.
export default defineConfig({
  testDir: "./browser",
  testMatch: "**/*.pw.ts",
  globalSetup: "./browser/globalSetup.ts",
  outputDir: "test-results/playwright",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: isCI,
  reporter: isCI ? [["github"], ["list"]] : [["list"]],
  use: {
    browserName: "chromium",
    headless: true,
    launchOptions: {
      ignoreDefaultArgs: [disabledFeatures],
      args: [
        keptDisabledFeatures,
        // Every test origin is a *.localhost name; pin them to the IPv4 loopback the servers bind.
        "--host-resolver-rules=MAP localhost 127.0.0.1, MAP *.localhost 127.0.0.1",
      ],
      ...(executablePath !== undefined ? { executablePath } : {}),
    },
  },
});
