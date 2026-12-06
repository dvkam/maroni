# Config, dependency, and runtime audit

This audit captures commit `cfa1878` on `main` from December 6, 2026. The baseline uses Node 20.20.2 and pnpm 9.9.0, as required by the existing project. Draft PR #1 covers Beacon relays, #2 covers Beacon and Taquito, and #3 covers the desktop Vite config, multisig build scripts, and the Debian build. The pnpm 12, Oxlint, Oxfmt, Vitest, TypeScript 7, agent text, interaction API, and wire-byte changes belong to separate tracks.

## Configs

| File | Finding | Recommendation |
| --- | --- | --- |
| `babel.config.json` | Package-local configs such as `packages/utils/babel.config.json` extend the root config. `packages/jest-config/jest.config.ts` sends JS, TS and JSX to `babel-jest`. In `@maroni/utils`, Babel transformed `export const v: number = 1` to `var v = exports.v = 1;`. It failed with `Missing initializer in const declaration. (1:14)` when config loading was disabled. | Keep it until those suites move. Vitest uses Vite's TS and JSX transform, esbuild on the installed Vite 6. Use the React plugin where JSX needs it. A SWC plugin is an option, not a requirement. Port SVG mocks, aliases, globals, jsdom and ESM dependencies before deleting the Jest presets. Desktop and web have their own Babel files. Expo and `jest-expo` use a separate Metro and native transform and mock pipeline. |
| `global.d.ts` | Four Vite apps reference it. None read `PUBLIC_URL`. Web's Vite config turns bare `*.svg` imports into React components. The `vite-plugin-sri` package has no types. Recomputed SHA-384 digests matched all 12 integrity attributes in the four built HTML entry points. | This branch removes `PUBLIC_URL`. Keep the SVG and SRI declarations until bare SVG imports migrate to `?react` and the SRI plugin has a typed declaration. A TypeScript 7.1 import-attribute declaration cannot change what Vite loads. |
| `nginx.conf` | Compose's `proxy` mounts it and maps a worker-specific port. Cucumber resets Compose before scenarios and supplies that port in the browser's RPC URL. A local Nginx run with a mock backend on port 20000 returned 204 for OPTIONS and 200 for GET and POST. All three responses included `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Methods: GET, POST, OPTIONS`. | Keep it for the sandbox. Do not use the wildcard CORS policy for a production wallet or RPC. A replacement must preserve preflights and concurrent test isolation. The probe did not run the Tezos sandbox or Cucumber. |
| `turbo.json` | Turbo 2.3.3's dry run reports 17 build, 15 type-check, and 17 lint commands in 22 workspace packages. Desktop build has 14 dependency tasks in the graph. Tests wait for dependency quick builds, and the release workflows cache `.turbo`. | Keep Turbo. A topological pnpm command can order packages, but replacing Turbo also means replacing task-specific dependencies, output caching, and watch behavior. Nx adds a migration without a demonstrated benefit here. |
| `vercel.json` | The root disables Git deployments. Web and both iframe projects enable them. The web config also rewrites client routes to `/`; iframe configs return Content Security Policy headers. The OAuth redirect page lists Vercel hosts, and iframe permissions refer to a CSP allowlist. | Keep the four files. A provider change must preserve root deployment suppression, deep links on page refresh, frame origins, and OAuth callbacks. The audit checked repository config, not Vercel dashboard state. |

## Package builds and app runtimes

### tsup

13 workspaces declare tsup. Most expose both CJS and ESM with declaration output through their package export maps. From the desktop workspace, Node resolved `@maroni/utils` to `dist/index.cjs` via `require` and `dist/index.js` via `import`. Both exposed 10 exports. With `--conditions=@maroni/source`, Node 20 resolved to `src/index.ts` and failed with `ERR_UNKNOWN_FILE_EXTENSION`. From mobile, Node resolved `@maroni/crypto/react-native` to `dist/mobile/index.cjs`. Metro explicitly requests that subpath. [tsup's maintainers recommend tsdown](https://github.com/egoist/tsup). Try tsdown first on utils. Compare the export map, artifact names, CJS `require`, ESM `import`, declarations and watch rebuilds. Remove bundling only after all consumers can load source or plain compiler output. No tsdown build was run.

### Electron

Keep Electron and prioritize a supported release. The installed Linux runtime occupied 263 MiB on disk. That is not the download size or a measure of memory use. `public/electron.js`, `public/preload.js`, and `electron-builder.yml` handle the app URL scheme, USB permissions, IPC, clipboard and backup access, signed packages and updates. [Tauri](https://v2.tauri.app/reference/webview-versions/) uses WKWebView, WebView2 and WebKitGTK. That can reduce download size, but the wallet would need a cross-platform Ledger bridge and an IPC and updater migration. [Electrobun](https://github.com/blackboardsh/electrobun) uses Bun and its own native bridge and packaging. Test Ledger import and signing on real hardware on each OS before choosing either. This audit did not build alternative runtimes or measure their size, startup time or memory use.

### Expo

Keep Expo and React Native. `expo config --type public --json` reported SDK 52, Android and iOS, Expo Router, SecureStore and an updates URL. Both native projects are checked in. Mobile uses a native crypto export and custom Metro resolution. Bare React Native would retain much of the UI, but the team would own the build and config integration it removes. Capacitor could share more web UI, but mobile still needs native secure storage, authentication redirects, crypto, and wallet lifecycle handling. Flutter or native Swift or Kotlin would require a new UI and bridges to the TS wallet logic. Before dropping Expo, compare a release build for each OS on secure storage after reinstall, backup compatibility, OAuth return, signing and app updates. No device or simulator comparison was run.

`expo install --check` flagged 18 SDK mismatches. It expected Expo `~52.0.49` instead of `52.0.27`, React Native `0.76.9` instead of `0.76.3`, and an older `react-native-svg`. Use the SDK matrix, not npm latest, when updating the mobile dependencies.

### TypeScript 7.1 notes for the migration

The forwarded release-candidate announcement covers ambient import attributes, source-phase Wasm imports, ES2026 types, the compiler API and content mappers, dynamic import extension rewriting, the WASI compiler, and checker changes. Do not infer runtime support from a new `lib`. Umami's shared config uses `noEmit`, so the dynamic rewrite switch does not apply to its current app checks. Compare cold and incremental check time, peak memory, declaration output, and DOM and conditional-type diagnostics before adopting 7.1. This audit did not change or run the compiler migration.

## Dependency decisions

The table covers 261 names in 806 declarations across 23 manifests. It includes peer and optional entries and 11 root `resolutions` pins that pnpm records as overrides. The resolved column strips peer suffixes from lockfile values. Registry latest is the npm tag at the time of the audit, not a compatibility claim. `pnpm --recursive outdated --long --format json` returned 186 names. Package manifests, tracked source and config, and `pnpm --recursive why tsup babel-jest vite-plugin-sri node-fetch depcheck` informed the decisions. A missing text match does not rule out native autolinking, peer dependencies or generated imports.

Drop means remove after the check in the last column. Rewrite means replace the limited behavior described there, not reimplement the entire upstream library. Do not write wallet cryptography, signing, password scoring or HTML sanitization from scratch.

This branch removes the two direct `node-fetch` declarations. The lockfile still contains the transitive dependency, so this does not show a bundle size reduction. Remove the unused [depcheck](https://github.com/depcheck/depcheck) setup separately. Its upstream repo is archived. Recheck each parent chain before changing a security pin. The root pins apply across the workspace, so a newer npm tag is not enough reason to bump one alone.

`@maroni/chains` has no tracked workspace consumer. Its TzKT rate limiter matches the one in `packages/tzkt` byte for byte. Confirm whether chains is a planned replacement before rewriting both copies or removing the package.

| Package | Declarations | Resolved | npm latest | Verdict | Evidence or next check |
| --- | ---: | --- | --- | --- | --- |
| `@airgap/beacon-types` | 2 | `4.4.0` | `4.8.0` | Drop | Draft PR #2 replaces this package with `@ecadlabs/beacon-types` (`4.9.0-ecad`). Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@airgap/beacon-wallet` | 6 | `4.4.0` | `4.8.1` | Drop | Draft PR #2 replaces this package with `@ecadlabs/beacon-wallet` (`4.9.0-ecad`). Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@babel/core` | 14 | `7.26.0` | `8.1.5` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@babel/preset-env` | 2 | `7.26.0` | `8.1.5` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@babel/preset-react` | 2 | `7.26.3` | `8.1.5` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@babel/preset-typescript` | 2 | `7.26.0` | `8.1.5` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@babel/runtime` | 3 | `7.26.0` | `8.1.5` | Keep | Babel-generated code and peers can import helpers. Trace generated output before removing. |
| `@chakra-ui/anatomy` | 3 | `2.3.4` | `2.3.4` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/cli` | 3 | `3.2.5` | `3.38.0` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/icons` | 4 | `2.2.4` | `2.2.4` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/react` | 5 | `2.8.2` | `3.38.0` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/storybook-addon` | 1 | `5.2.5` | `5.2.5` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@chakra-ui/styled-system` | 3 | `2.12.0` | `2.12.0` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/system` | 3 | `2.6.2` | `2.6.2` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chakra-ui/theme-tools` | 2 | `2.2.6` | `2.2.6` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@chriscdn/promise-semaphore` | 4 | `2.0.9` | `4.0.2` | Rewrite | Two TzKT rate limiters use it directly. Share one small queue only after tests cover fairness, rejections and slot release. |
| `@chromatic-com/storybook` | 1 | `3.2.3` | `5.6.1` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@cucumber/cucumber` | 1 | `11.1.1` | `13.3.0` | Upgrade | Upgrade the browser and E2E runners together. Run the same sandbox features against the pinned Chromium revision. |
| `@electron/fuses` | 1 | `1.8.0` | `2.1.3` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `@electron/notarize` | 1 | `2.5.0` | `3.1.2` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `@emotion/is-prop-valid` | 2 | `1.3.1` | `1.4.0` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@emotion/react` | 5 | `11.14.0` | `11.14.0` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@emotion/styled` | 5 | `11.14.0` | `11.14.1` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `@expo/vector-icons` | 1 | `14.0.4` | `15.1.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `@hookform/resolvers` | 2 | `3.9.1` | `7.0.12` | Upgrade | Keep the form resolver compatible with React Hook Form and Zod. Test network and account validation. |
| `@hotjar/browser` | 1 | `1.0.9` | `1.0.9` | Keep | Tracked use in `AccountInfoModal.tsx`. No newer registry version. |
| `@ledgerhq/devices` | 1 | `8.4.4` | `8.19.1` | Keep | Ledger transport metadata depends on it. Trace peers before removing the direct declaration. |
| `@ledgerhq/hw-transport-webusb` | 2 | `6.27.1` | `6.35.0` | Upgrade | Move to the Ledger device transport kit only after a hardware test. npm marks the current transport unmaintained. |
| `@playwright/test` | 1 | `1.49.1` | `1.65.2` | Upgrade | Upgrade the browser and E2E runners together. Run the same sandbox features against the pinned Chromium revision. |
| `@react-native-async-storage/async-storage` | 1 | `2.1.0` | `3.1.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `@react-native-google-signin/google-signin` | 1 | `Git 27bf08c` | `17.0.0` | Keep | Installed from Git and autolinked in the native project. Compare with the matching npm release before dropping the Git reference. |
| `@react-navigation/bottom-tabs` | 1 | `7.2.0` | `7.22.0` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `@react-navigation/native` | 1 | `7.0.14` | `7.5.2` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `@reduxjs/toolkit` | 3 | `2.5.0` | `2.16.0` | Upgrade | Keep Redux Toolkit and React bindings compatible. Load persisted store fixtures after upgrading. |
| `@reown/walletkit` | 2 | `1.0.1` | `1.7.0` | Upgrade | Update together and test WalletConnect pairing, session restore and signing. |
| `@sentry/react` | 1 | `9.1.0` | `11.23.0` | Upgrade | Keep the provider SDKs instead of writing analytics clients. Recheck consent, event names and filtering. |
| `@storybook/addon-essentials` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/addon-interactions` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/addon-links` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/addon-onboarding` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/addon-themes` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/blocks` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/components` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/manager-api` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/preview-api` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/react` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/react-vite` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/test` | 1 | `8.4.7` | `8.6.15` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@storybook/types` | 1 | `8.4.7` | `8.6.14` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `@stylistic/eslint-plugin` | 1 | `2.12.1` | `6.0.1` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@svgr/core` | 1 | `8.1.0` | `8.1.0` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `@svgr/plugin-jsx` | 1 | `8.1.0` | `8.1.0` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `@svgr/plugin-svgo` | 1 | `8.1.0` | `8.1.0` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `@tamagui/babel-plugin` | 1 | `1.123.0` | `2.7.7` | Upgrade | Update Tamagui packages together and check native style compilation. |
| `@tamagui/config` | 1 | `1.123.0` | `3.3.3` | Upgrade | Update Tamagui packages together and check native style compilation. |
| `@tamagui/lucide-icons` | 1 | `1.123.14` | `2.0.0-rc.26` | Upgrade | Rename to `@tamagui/lucide-icons-2` with the Tamagui update. npm marks the old name deprecated. |
| `@tanstack/eslint-plugin-query` | 1 | `5.62.9` | `5.108.5` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@tanstack/react-query` | 4 | `5.62.11` | `5.108.5` | Upgrade | Four workspaces depend on the query cache. Check polling and refetch after network switches. |
| `@tanstack/react-query-devtools` | 1 | `5.62.11` | `5.108.5` | Keep | No tracked direct use found. Check test setup, generated code or peer consumers before removing. |
| `@taquito/beacon-wallet` | 1 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/ledger-signer` | 3 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/local-forging` | 1 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/michel-codec` | 4 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/rpc` | 7 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/signer` | 7 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/taquito` | 5 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@taquito/utils` | 8 | `23.0.0-beta.1` | `25.2.0` | Upgrade | Update together in draft PR #2. Validate Beacon relay, signing, and Michelson vectors alongside types. |
| `@testing-library/dom` | 6 | `10.4.0` | `10.4.2` | Keep | Test helpers are separate from the runner. Retain tests during the Vitest migration. |
| `@testing-library/jest-dom` | 4 | `6.6.3` | `8.0.0` | Keep | Test helpers are separate from the runner. Retain tests during the Vitest migration. |
| `@testing-library/react` | 6 | `16.1.0` | `16.3.3` | Keep | Test helpers are separate from the runner. Retain tests during the Vitest migration. |
| `@testing-library/user-event` | 4 | `14.5.2` | `14.6.14` | Keep | Test helpers are separate from the runner. Retain tests during the Vitest migration. |
| `@toruslabs/customauth` | 3 | `16.0.6` | `23.0.0` | Upgrade | Update the auth SDKs together. Verify browser and native redirects and account recovery. |
| `@trilitech-umami/umami-embed` | 1 | `0.3.1` | `0.3.3` | Upgrade | Used for the iframe SDK contract. Verify host callbacks and origin validation against the new release. |
| `@types/babel__core` | 12 | `7.20.5` | `7.20.5` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@types/babel__preset-env` | 1 | `7.9.7` | `7.10.0` | Keep | Jest compiles workspace TS and JSX with these presets; Expo and Vite React have separate Babel paths. |
| `@types/crypto-js` | 1 | `4.2.2` | `4.2.2` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `@types/eslint` | 12 | `8.56.11` | `9.6.1` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@types/identity-obj-proxy` | 1 | `3.0.2` | `3.0.2` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `@types/jest` | 15 | `29.5.14` | `30.0.0` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `@types/lodash` | 11 | `4.17.7` | `4.17.28` | Keep | Active utility library. Native helpers can replace trivial calls, though deep merge and deep equality semantics require care. |
| `@types/md5` | 2 | `2.3.5` | `2.3.6` | Keep | Used to derive identicon colors, not for wallet security. Preserve existing colors if replacing. |
| `@types/node` | 3 | `22.10.3` | `26.6.11` | Upgrade | Align types with the Node runtime. The manifest already advertises Node 22 APIs while CI runs Node 20. |
| `@types/papaparse` | 1 | `5.3.15` | `5.5.2` | Keep | Keep parsers and sanitizers maintained rather than hand-writing edge cases. |
| `@types/pluralize` | 1 | `0.0.33` | `0.0.33` | Keep | Type definitions for `pluralize`. Remove together with `pluralize` if count helpers replace it. |
| `@types/promise-retry` | 3 | `1.1.6` | `1.1.6` | Keep | Retry callers share rate-limit and backoff behavior. Native timers alone are not a replacement. |
| `@types/react` | 6 | `18.3.12` | `19.3.3` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `@types/react-dom` | 5 | `18.3.1` | `19.3.0` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `@types/react-test-renderer` | 2 | `18.3.0` | `19.3.1` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `@types/sanitize-html` | 1 | `2.13.0` | `2.16.2` | Keep | Keep parsers and sanitizers maintained rather than hand-writing edge cases. |
| `@types/zxcvbn` | 1 | `4.4.5` | `4.4.5` | Keep | Password strength model and its types. A homemade scorer would change password acceptance. |
| `@typescript-eslint/eslint-plugin` | 1 | `8.19.0` | `8.74.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@typescript-eslint/parser` | 1 | `8.19.0` | `8.74.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@typescript-eslint/utils` | 1 | `^7.15.0 override` | `8.74.0` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `@tzkt/sdk-api` | 7 | `2.2.1` | `2.2.1` | Keep | Library types and fixtures agree with the TzKT client. Retest query strings and payload validation before changing. |
| `@maroni/components` | 2 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/core` | 9 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/crypto` | 4 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/data-polling` | 3 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/embed-iframe` | 1 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/eslint-config` | 18 | `workspace` | n/a | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `@maroni/jest-config` | 14 | `workspace` | n/a | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `@maroni/multisig` | 6 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/social-auth` | 6 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/state` | 6 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/test-utils` | 11 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/tezos` | 12 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/typescript-config` | 19 | `workspace` | n/a | Keep | Shared compiler policy stays needed across toolchains. |
| `@maroni/tzkt` | 9 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@maroni/utils` | 13 | `workspace` | n/a | Keep | Workspace module imports or exports. Retain the package boundary. |
| `@vercel/analytics` | 1 | `1.4.1` | `2.0.1` | Upgrade | Keep the provider SDKs instead of writing analytics clients. Recheck consent, event names and filtering. |
| `@vitejs/plugin-react` | 4 | `4.3.4` | `6.3.1` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `@walletconnect/core` | 1 | `2.16.2` | `2.26.1` | Upgrade | Update together and test WalletConnect pairing, session restore and signing. |
| `@walletconnect/jsonrpc-utils` | 2 | `1.0.8` | `1.0.8` | Keep | Tracked use in `useSignWithWalletConnect.tsx`. No newer registry version. |
| `@walletconnect/types` | 2 | `2.17.3` | `2.26.1` | Upgrade | Update together and test WalletConnect pairing, session restore and signing. |
| `@walletconnect/utils` | 2 | `2.17.3` | `2.26.1` | Upgrade | Update together and test WalletConnect pairing, session restore and signing. |
| `@web3auth/base` | 1 | `9.5.3` | `9.7.0` | Upgrade | Update the auth SDKs together. Verify browser and native redirects and account recovery. |
| `@web3auth/base-provider` | 1 | `9.5.3` | `9.7.0` | Upgrade | Update the auth SDKs together. Verify browser and native redirects and account recovery. |
| `@web3auth/react-native-sdk` | 1 | `8.1.0` | `10.0.0` | Upgrade | Update the auth SDKs together. Verify browser and native redirects and account recovery. |
| `babel-jest` | 12 | `29.7.0` | `30.5.2` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `bignumber.js` | 6 | `9.1.2` | `11.1.5` | Keep | Do not write wallet cryptography, signing or decimal arithmetic in-house. Upgrade only against known vectors. |
| `bip39` | 5 | `3.1.0` | `3.1.2` | Keep | Do not write wallet cryptography, signing or decimal arithmetic in-house. Upgrade only against known vectors. |
| `body-parser` | 1 | `^1.20.3 override` | `2.4.0` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `buffer` | 1 | `6.0.3` | `6.0.3` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `cookie` | 1 | `^0.7.2 override` | `2.0.2` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `cross-env` | 2 | `7.0.3` | `10.1.0` | Keep | Desktop and web test scripts set the test time zone through this cross-platform CLI. |
| `crypto-browserify` | 1 | `3.12.1` | `3.12.1` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `date-fns` | 5 | `4.1.0` | `4.4.0` | Keep | Active date formatting and arithmetic library. Native Intl helpers can replace simple calls, though not every parsing or locale case. |
| `depcheck` | 18 | `1.4.7` | `1.4.7` | Drop | No tracked caller or script. Only manifests and unused `.depcheckrc` files name it. |
| `electron` | 1 | `33.2.1` | `45.6.1` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `electron-builder` | 1 | `25.1.8` | `26.18.0` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `electron-log` | 1 | `5.2.4` | `5.4.4` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `electron-updater` | 1 | `6.3.9` | `6.8.11` | Upgrade | Current Electron is old. Update with packaging, WebUSB, updater, IPC and deep link checks. |
| `electronmon` | 1 | `2.0.3` | `2.0.4` | Keep | Desktop dev restart script uses it. No effect on distributed wallet. |
| `elliptic` | 1 | `^6.6.1 override` | `6.6.1` | Keep | Do not write wallet cryptography, signing or decimal arithmetic in-house. Upgrade only against known vectors. |
| `esbuild` | 1 | `^0.23.0 override` | `0.28.2` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `eslint` | 19 | `8.57.0` | `10.16.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-config-expo` | 1 | `8.0.1` | `58.0.4` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-import-resolver-typescript` | 1 | `3.7.0` | `4.4.6` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-chakra-ui` | 1 | `0.11.0` | `0.12.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-deprecation` | 1 | `3.0.0` | `3.0.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-import` | 1 | `2.31.0` | `2.32.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-jest` | 1 | `28.10.0` | `29.17.2` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-jest-dom` | 1 | `5.5.0` | `5.12.0` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-playwright` | 1 | `2.1.0` | `2.12.2` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-react` | 1 | `7.37.3` | `7.37.5` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-react-hooks` | 1 | `5.1.0` | `7.1.1` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-react-redux` | 1 | `4.2.0` | `4.2.2` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-storybook` | 1 | `0.11.2` | `11.0.2` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-testing-library` | 1 | `7.1.1` | `7.16.3` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-tsdoc` | 1 | `0.4.0` | `0.5.4` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `eslint-plugin-unused-imports` | 1 | `4.1.4` | `4.4.1` | Drop | Compare active rules and exceptions on the Oxlint track before removal. |
| `expo` | 1 | `52.0.27` | `58.1.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-auth-session` | 1 | `6.0.2` | `58.0.20` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-blur` | 1 | `14.0.2` | `58.0.6` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-clipboard` | 1 | `7.0.1` | `58.0.4` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-constants` | 1 | `17.0.4` | `58.0.16` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-dev-client` | 1 | `5.0.10` | `58.0.22` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-font` | 1 | `13.0.3` | `58.0.12` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-haptics` | 1 | `14.0.1` | `58.0.8` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-linking` | 1 | `7.0.4` | `58.0.17` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-random` | 1 | `14.0.1` | `14.0.1` | Drop | This package is deprecated and has no tracked JS import. Check native autolinking before removal and use `expo-crypto` if needed. |
| `expo-router` | 1 | `4.0.17` | `58.0.34` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-secure-store` | 1 | `14.0.1` | `58.0.3` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-splash-screen` | 1 | `0.29.21` | `58.0.15` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-status-bar` | 1 | `2.0.1` | `58.0.5` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-symbols` | 1 | `0.2.1` | `58.0.5` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-system-ui` | 1 | `4.0.7` | `58.0.7` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-updates` | 1 | `0.26.13` | `58.0.23` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `expo-web-browser` | 1 | `14.0.2` | `58.1.0` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `express` | 1 | `^4.20.0 override` | `5.3.0` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `focus-visible` | 1 | `5.2.1` | `5.2.1` | Rewrite | Check browser floor and theme behavior before switching the JS polyfill to CSS `:focus-visible`. |
| `framer-motion` | 6 | `11.15.0` | `15.0.1` | Keep | Chakra 2 tokens, icons, theme tools and Emotion peers are coupled. Chakra 3 needs a theme migration. |
| `https-browserify` | 1 | `1.0.0` | `1.0.0` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `identity-obj-proxy` | 1 | `3.0.0` | `3.0.0` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `immer` | 3 | `10.1.1` | `11.2.14` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `jest` | 17 | `29.7.0` | `30.5.2` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `jest-canvas-mock` | 2 | `2.5.2` | `2.5.8` | Keep | Canvas test fixtures use it. Verify the Vitest adapter before dropping it. |
| `jest-environment-jsdom` | 1 | `29.7.0` | `30.5.2` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `jest-expo` | 1 | `52.0.3` | `58.0.16` | Keep | Expo tests load native-module mocks through this preset. Replace only after a native mock parity check. |
| `jest-fail-on-console` | 1 | `3.3.1` | `3.3.4` | Drop | Replace the configured Jest console-failure hook with a Vitest setup check. |
| `jest-resolve` | 1 | `29.7.0` | `30.5.1` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `jest-transformer-svg` | 1 | `2.0.2` | `2.1.0` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `jest-watch-typeahead` | 1 | `2.2.2` | `3.0.1` | Drop | Remove with Jest after matching transforms, mocks, watch mode and coverage in Vitest. |
| `level` | 1 | `9.0.0` | `10.0.0` | Keep | Used by `apps/desktop/public/electron.js` to migrate legacy LevelDB wallet backups. Check custom store encoding and peers before changing the set. |
| `level-supports` | 1 | `6.0.0` | `6.2.0` | Keep | Declared alongside `level` in `apps/desktop/package.json` for legacy LevelDB backup migration. Check custom store encoding and peers before changing the set. |
| `level-transcoder` | 1 | `1.0.1` | `1.0.1` | Keep | Declared alongside `level` in `apps/desktop/package.json` for legacy LevelDB backup migration. Check custom store encoding and peers before changing the set. |
| `lodash` | 12 | `4.17.21` | `4.18.1` | Keep | Active utility library. Native helpers can replace trivial calls, though deep merge and deep equality semantics require care. |
| `madge` | 18 | `8.0.0` | `8.0.0` | Keep | Repo still has a circular-dependency check. A replacement must follow TS aliases and workspace exports. |
| `md5` | 2 | `2.3.0` | `2.3.0` | Keep | Used to derive identicon colors, not for wallet security. Preserve existing colors if replacing. |
| `micromatch` | 1 | `^4.0.8 override` | `4.0.8` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `mockdate` | 4 | `3.0.5` | `3.0.5` | Keep | Test helpers are separate from the runner. Retain tests during the Vitest migration. |
| `mockstate` | 1 | `0.0.7` | `0.0.7` | Keep | No tracked direct use found. Check test setup, generated code or peer consumers before removing. |
| `node-fetch` | 2 | `2.7.0` | `3.3.2` | Drop | This branch removes both direct declarations. No tracked code imports the package. Taquito still brings it in. |
| `node-libs-react-native` | 1 | `1.2.1` | `1.2.1` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `ordinal` | 2 | `1.0.3` | `1.0.3` | Rewrite | One tracked caller builds English approver labels. Test 11th, 12th, 13th and 21st before replacing suffix logic. |
| `pako` | 1 | `2.1.0` | `3.0.3` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `papaparse` | 2 | `5.4.1` | `5.7.1` | Keep | Keep parsers and sanitizers maintained rather than hand-writing edge cases. |
| `patch-package` | 1 | `8.0.0` | `8.0.1` | Keep | No tracked direct use found. Check test setup, generated code or peer consumers before removing. |
| `path-to-regexp` | 1 | `^0.1.11 override` | `9.0.1` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `pluralize` | 2 | `8.0.0` | `8.0.0` | Keep | Active English pluralization helper. Simple count checks can replace trivial calls, though irregular plural rules require tests. |
| `prettier` | 18 | `3.4.2` | `3.10.2` | Drop | Match formatting coverage on the Oxfmt track before removal. Check Gherkin support separately. |
| `prettier-plugin-gherkin` | 1 | `3.1.1` | `4.0.0` | Drop | Match formatting coverage on the Oxfmt track before removal. Check Gherkin support separately. |
| `process` | 2 | `0.11.10` | `0.11.10` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `promise-retry` | 3 | `2.0.1` | `2.0.1` | Keep | Retry callers share rate-limit and backoff behavior. Native timers alone are not a replacement. |
| `react` | 9 | `18.3.1` | `19.3.1` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `react-dom` | 8 | `18.3.1` | `19.3.1` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `react-error-boundary` | 2 | `5.0.0` | `6.1.6` | Upgrade | Verify that the desktop and web fallback and reset behavior survive the major version bump. |
| `react-hook-form` | 4 | `7.54.2` | `7.93.0` | Upgrade | Keep the form resolver compatible with React Hook Form and Zod. Test network and account validation. |
| `react-native` | 1 | `0.76.3` | `0.88.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-auth0` | 1 | `4.0.0` | `6.2.1` | Upgrade | Update the auth SDKs together. Verify browser and native redirects and account recovery. |
| `react-native-crypto` | 1 | `2.2.0` | `2.2.1` | Keep | Native crypto implementation or compatibility shim. Validate persisted wallet decryption and signing before any replacement. |
| `react-native-gesture-handler` | 1 | `2.20.2` | `3.5.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-get-random-values` | 1 | `1.11.0` | `2.1.0` | Keep | Native crypto implementation or compatibility shim. Validate persisted wallet decryption and signing before any replacement. |
| `react-native-quick-crypto` | 2 | `0.7.11` | `1.1.10` | Keep | Native crypto implementation or compatibility shim. Validate persisted wallet decryption and signing before any replacement. |
| `react-native-randombytes` | 1 | `3.6.1` | `3.6.2` | Drop | This package is deprecated. Check the `react-native-crypto` dependency and native autolinking before removal, then use `react-native-get-random-values`. |
| `react-native-reanimated` | 1 | `3.16.7` | `4.8.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-safe-area-context` | 1 | `4.12.0` | `5.11.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-screens` | 1 | `4.1.0` | `4.31.0` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-svg` | 1 | `15.11.1` | `15.16.2` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-web` | 1 | `0.19.13` | `0.21.4` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-native-webview` | 1 | `13.12.2` | `14.0.1` | Upgrade | Upgrade as a set under Expo SDK compatibility checks. Do not pick native versions independently. |
| `react-player` | 2 | `2.16.0` | `3.4.0` | Keep | Preserve UI behavior and browser accessibility before replacing. |
| `react-qrcode-logo` | 2 | `3.0.0` | `4.1.0` | Keep | Preserve UI behavior and browser accessibility before replacing. |
| `react-redux` | 5 | `9.2.0` | `9.3.1` | Upgrade | Keep Redux Toolkit and React bindings compatible. Load persisted store fixtures after upgrading. |
| `react-refresh` | 1 | `0.16.0` | `0.19.0` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `react-remove-scroll` | 3 | `2.6.2` | `2.7.2` | Keep | Preserve UI behavior and browser accessibility before replacing. |
| `react-responsive-carousel` | 2 | `3.2.23` | `3.2.23` | Keep | Preserve UI behavior and browser accessibility before replacing. |
| `react-router` | 1 | `6.26.1` | `8.5.3` | Upgrade | Update both router packages together. Verify nested routes, redirects and back navigation. |
| `react-router-dom` | 4 | `6.26.1` | `7.18.7` | Upgrade | Update both router packages together. Verify nested routes, redirects and back navigation. |
| `react-test-renderer` | 3 | `18.3.1` | `19.3.1` | Keep | React and renderer versions must match Expo and Chakra. Treat the React 19 migration as a separate change. |
| `redux` | 3 | `5.0.1` | `5.0.1` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `redux-persist` | 3 | `6.0.0` | `6.0.0` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `redux-persist-transform-encrypt` | 1 | `5.1.1` | `5.1.1` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `redux-thunk` | 1 | `3.1.0` | `3.1.0` | Keep | Retain until fixture checks cover persisted Redux migrations and encrypted backup compatibility. |
| `rimraf` | 20 | `6.0.1` | `6.1.4` | Rewrite | Clean scripts can share a Node `fs.rm` helper. Preserve missing-directory handling and Windows behavior. |
| `rollup` | 1 | `^4.22.4 override` | `4.70.0` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `sanitize-html` | 2 | `2.14.0` | `2.18.2` | Keep | Keep parsers and sanitizers maintained rather than hand-writing edge cases. |
| `sass` | 2 | `1.83.0` | `1.108.2` | Keep | No tracked direct use found. Check test setup, generated code or peer consumers before removing. |
| `send` | 1 | `^0.19.0 override` | `1.2.1` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `serve-static` | 1 | `^1.16.0 override` | `2.2.1` | Keep | Keep until `pnpm why` and security checks show parent dependency updates make the root pin redundant. |
| `start-server-and-test` | 1 | `2.0.9` | `3.0.13` | Keep | Desktop E2E waits for Vite preview to become ready before running Cucumber. |
| `storybook` | 1 | `8.4.7` | `11.0.2` | Upgrade | Upgrade Storybook and its addons together. Retest Chakra integration and replace discontinued addons. |
| `stream-browserify` | 1 | `3.0.0` | `3.0.0` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `stream-http` | 1 | `3.2.0` | `3.2.0` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `styled-components` | 1 | `6.1.14` | `6.7.0` | Keep | Mobile onboarding uses its styled helpers. Consolidate styling only after migration tests preserve mobile layouts. |
| `tamagui` | 1 | `1.123.4` | `3.3.3` | Upgrade | Update Tamagui packages together and check native style compilation. |
| `ts-node` | 1 | `10.9.2` | `10.9.2` | Keep | Cucumber consumes transpilation through `ts-node/register`. Revisit after a test of TS 7 and the E2E loader. |
| `tsup` | 13 | `8.3.5`, `8.5.0` | `9.0.0` | Keep | Emits CJS, ESM and declarations today. Replace with tsdown or remove builds after export parity tests. |
| `turbo` | 1 | `2.3.3` | `2.11.13` | Upgrade | Task graph and output cache are in use. Compare dry-run graphs and build hashes across versions. |
| `typedoc` | 1 | `0.27.6` | `0.28.20` | Upgrade | Desktop uses it to generate API docs. Verify renderer types and the missing-exports plugin after the TS 7 migration. |
| `typedoc-plugin-missing-exports` | 1 | `3.1.0` | `4.1.4` | Upgrade | Desktop uses it to generate API docs. Verify renderer types and the missing-exports plugin after the TS 7 migration. |
| `typescript` | 20 | `5.7.2`, `5.7.3`, `5.9.2` | `7.0.2` | Upgrade | Track this upgrade under TypeScript 7. Compare compiler and declaration emit across workspaces. |
| `util` | 1 | `0.12.5` | `0.12.5` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `vite` | 4 | `6.0.6` | `8.4.1` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `vite-plugin-checker` | 1 | `0.8.0` | `1.1.0` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `vite-plugin-node-polyfills` | 4 | `0.17.0` | `0.28.0` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `vite-plugin-sri` | 4 | `0.0.2` | `0.0.2` | Keep | All four Vite build configs insert integrity attributes. No current need to maintain a replacement. |
| `vite-plugin-svgr` | 3 | `4.3.0` | `5.2.0` | Upgrade | Update Vite and its plugins together on a supported Node version. Diff HTML and SVG output. |
| `vm-browserify` | 1 | `1.1.2` | `1.1.2` | Keep | Provides Metro and renderer compatibility with Node-shaped APIs. Remove individual shims only after a native and browser bundle audit. |
| `zod` | 8 | `3.24.1` | `4.6.7` | Upgrade | Pin this runtime schema upgrade to decoding and error-message tests. |
| `zxcvbn` | 1 | `4.4.2` | `4.4.2` | Keep | Password strength model and its types. A homemade scorer would change password acceptance. |

## Verification

The locked install finished after enabling Yarn for the Git-hosted Google Sign-In package. On the unchanged base, `turbo run build check-types lint:ci --continue` reported 48 successful tasks out of 49. The remaining task, `@maroni/mobile#lint:ci`, failed on deprecated Taquito `b58cencode` and `prefix` calls in `apps/mobile/services/auth/Auth.ts:73`. The lint command treats warnings as errors.

This branch removes the unused `PUBLIC_URL` declaration and the desktop and web `node-fetch` entries from the manifests and lockfile importers. It leaves the transitive resolutions unchanged. `pnpm install --frozen-lockfile` passed after the cleanup. Both iframe type checks passed. Jest passed 945 desktop tests in 130 suites and 630 web tests in 95 suites. The full Turbo run again reported 48 successful tasks out of 49, with the same pre-existing mobile lint failure.
