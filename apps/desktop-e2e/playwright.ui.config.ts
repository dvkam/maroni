import { defineConfig } from "@playwright/test";

const executablePath =
  process.env["MARONI_CHROMIUM_EXECUTABLE"] ?? process.env["UMAMI_CHROMIUM_EXECUTABLE"];

export default defineConfig({
  testMatch: "**/interaction-api.spec.ts",
  use: {
    viewport: { width: 1440, height: 1024 },
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: [
    { command: "pnpm --dir ../desktop preview --strictPort", port: 3000 },
    { command: "pnpm --dir ../web preview --strictPort --host 127.0.0.1 --port 4173", port: 4173 },
  ],
});
