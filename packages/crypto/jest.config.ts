import baseConfig from "@umami/jest-config";
import type { Config } from "jest";

const config: Config = {
  ...baseConfig,

  testTimeout: 10000,
  rootDir: "./",
  setupFiles: ["<rootDir>/src/setupPolyfills.ts"],
  setupFilesAfterEnv: ["<rootDir>/src/setupTests.ts"],
};
export default config;
