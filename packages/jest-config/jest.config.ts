import { type Config } from "jest";

process.env["DEBUG_PRINT_LIMIT"] ||= "40000";

const config: Config = {
  bail: 1,

  clearMocks: true,

  collectCoverage: process.env["DEV"] !== "true",

  coverageDirectory: "coverage",

  coveragePathIgnorePatterns: [
    "/node_modules/",
    "/dist/",
    "testUtils.ts",
    "index.ts",
    "/src/assets/icons/",
  ],

  coverageReporters: ["json-summary", "text", "lcov"],

  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },

  moduleNameMapper: {
    "\\.(css|scss)$": "identity-obj-proxy",
    "\\.(png|gif)$": "@umami/jest-config/fileMock",
  },

  reporters: ["default", "summary"],

  resetMocks: true,

  resetModules: true,

  testEnvironment: "jsdom",

  testLocationInResults: true,

  testMatch: ["<rootDir>/src/**/?(*.)+(spec|test).[tj]s?(x)"],

  transform: {
    "\\.[jt]sx?$": "babel-jest",
    "\\.svg$": "jest-transformer-svg",
  },

  transformIgnorePatterns: [
    "/node_modules/(?!(?:@noble|@scure|@stablelib|multiformats|redux-persist-transform-encrypt|uint8arrays)/)",
  ],

  verbose: true,

  watchPlugins: ["jest-watch-typeahead/filename", "jest-watch-typeahead/testname"],
};

export default config;
