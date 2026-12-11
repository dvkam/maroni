import { defineConfig } from "@playwright/test";

import {
  DESKTOP_WINDOW,
  GALLERY_APPS,
  type GalleryAppName,
  type GallerySize,
  WEB_PHONE,
  WEB_WIDE,
  galleryOrigin,
} from "./gallery/apps";
import { contextOptions } from "./gallery/test";

const isCI = Boolean(process.env["CI"]);
// CI and local runs use the same pinned Chromium Headless Shell; see .github/workflows/web-flows.yaml.
const executablePath = process.env["MARONI_CHROMIUM_EXECUTABLE"];

const project = (name: string, app: GalleryAppName, size: GallerySize) => ({
  name,
  testDir: `./gallery/${app}`,
  use: { ...contextOptions(size), galleryAppName: app, gallerySize: size },
});

const serve = (app: GalleryAppName, config?: string) => ({
  command: `node serve-dist.ts --root ../${app}/dist-gallery${config === undefined ? "" : ` --config ${config}`} --port ${GALLERY_APPS[app].port}`,
  url: `${galleryOrigin(GALLERY_APPS[app])}/gallery/index.html`,
  reuseExistingServer: false,
  stdout: "ignore" as const,
  stderr: "pipe" as const,
});

// The screen gallery: every state of every entry in apps/web/gallery and apps/desktop/gallery,
// rendered from the apps' own components in their gallery builds (`pnpm build:gallery` in each
// app), checked and captured. Captures go to $MARONI_SCREENS_DIR (default: screens/), with an
// index.html that shows them all. See README.md.
export default defineConfig({
  outputDir: "test-results/gallery",
  fullyParallel: true,
  ...(isCI ? { workers: 2 } : {}),
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  timeout: 180_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report/gallery", open: "never" }]],
  globalTeardown: "./gallery/writeIndex.ts",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    ...(executablePath !== undefined ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    project("gallery-web-wide", "web", WEB_WIDE),
    project("gallery-web-phone", "web", WEB_PHONE),
    project("gallery-desktop", "desktop", DESKTOP_WINDOW),
  ],
  webServer: [serve("web", "../web/vercel.json"), serve("desktop")],
});
