import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import svgr from "vite-plugin-svgr";
import { defineConfig } from "vitest/config";

const workspace = basename(process.cwd());
const require = createRequire(import.meta.url);
const isAppWithCanvas = workspace === "desktop" || workspace === "web";
const setups: Record<string, string[]> = {
  chains: ["./src/setupTests.ts"],
  components: ["./src/setupPolyfills.ts", "./src/setupTests.ts"],
  core: ["./src/setupTests.ts"],
  crypto: ["./src/setupTests.ts"],
  "data-polling": ["./src/setupPolyfills.ts", "./src/setupTests.ts"],
  desktop: ["./src/setupTestsGlobal.ts", "vitest-canvas-mock", "./src/setupTests.tsx"],
  mobile: ["./setupTests.tsx"],
  multisig: ["./src/setupTests.ts"],
  "social-auth": ["./src/setupTests.ts"],
  state: ["./src/setupTests.ts", "./src/setupTestsAfterEnv.ts"],
  tezos: ["./src/setupTests.ts"],
  tzkt: ["./src/setupTests.ts"],
  web: ["./src/setupTests.ts", "vitest-canvas-mock", "./src/setupTestsAfterEnv.ts"],
};
const timeouts: Record<string, number> = {
  crypto: 10000,
  desktop: 20000,
  state: 15000,
  tezos: 15000,
};

process.env.DEBUG_PRINT_LIMIT ||= "40000";

// Tests load workspace packages from their source, never from `dist`, so a build that is stale or
// missing cannot be what gets tested. Each export that names a `@maroni/source` file is aliased
// to it. An alias leaves the resolution of third-party packages as it was, which adding the
// `@maroni/source` export condition would not.
const packagesDir = fileURLToPath(new URL("./packages/", import.meta.url));
const sourceAliases = readdirSync(packagesDir).flatMap(dir => {
  const manifestPath = resolve(packagesDir, dir, "package.json");
  if (!existsSync(manifestPath)) {
    return [];
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    name: string;
    exports?: Record<string, string | Record<string, string>>;
  };
  return Object.entries(manifest.exports ?? {}).flatMap(([subpath, target]) => {
    const source = typeof target === "string" ? undefined : target["@maroni/source"];
    if (!source) {
      return [];
    }
    const id = `${manifest.name}${subpath.slice(1)}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [{ find: new RegExp(`^${id}$`), replacement: resolve(packagesDir, dir, source) }];
  });
});

export default defineConfig({
  plugins: [svgr({ include: "**/*.svg", svgrOptions: { titleProp: true } })],
  resolve: {
    alias: [
      ...sourceAliases,
      {
        find: /^@ecadlabs\/beacon-wallet$/,
        replacement: require.resolve("@ecadlabs/beacon-wallet"),
      },
      ...(workspace === "mobile"
        ? [
            {
              find: /^react-native$/,
              replacement: resolve(process.cwd(), "test/reactNativeMock.tsx"),
            },
          ]
        : []),
    ],
  },
  test: {
    globals: true,
    clearMocks: true,
    passWithNoTests: workspace === "test-utils",
    environment: ["mobile", "test-utils", "utils"].includes(workspace) ? "node" : "jsdom",
    environmentOptions: isAppWithCanvas ? { jsdom: { pretendToBeVisual: true } } : {},
    include: [
      workspace === "mobile" ? "**/*.test.{ts,tsx}" : "src/**/*.{test,spec}.{ts,tsx,js,jsx}",
    ],
    setupFiles: setups[workspace] ?? [],
    sequence: { setupFiles: "list" },
    testTimeout: timeouts[workspace] ?? 5000,
    server: {
      deps: {
        inline: ["redux-persist-transform-encrypt", /@testing-library\/react-native/],
      },
    },
    // ReactPlayer lazy-loads CommonJS modules through extensionless paths.
    ...(workspace === "web"
      ? { deps: { optimizer: { client: { enabled: true, include: ["react-player"] } } } }
      : {}),
    coverage: {
      provider: "istanbul",
      reporter: ["json-summary", "text", "lcov"],
      reportOnFailure: true,
      exclude: [
        "**/dist/**",
        "**/testUtils.ts",
        "**/index.ts",
        "**/src/assets/icons/**",
        // Files marked with `/* istanbul ignore file */` (stripped before coverage instrumentation)
        "**/packages/social-auth/src/{Email,Facebook,Google,Reddit,Twitter}Auth.ts",
        "**/packages/data-polling/src/useGetOperations.tsx",
        "**/packages/state/src/createAsyncMigrate.ts",
        "**/packages/core/src/execute.ts",
        "**/apps/desktop/src/{index,Router}.tsx",
        "**/apps/desktop/src/components/Onboarding/FakeAccount.tsx",
        "**/apps/mobile/setupTests.tsx",
        "**/apps/mobile/test/**",
      ],
      thresholds: { branches: 70, functions: 70, lines: 70, statements: 70 },
    },
  },
});
