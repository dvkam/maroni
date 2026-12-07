# Modernize the Umami toolchain

## Current tools

| Area            | Tools and entry points                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace       | The root `package.json` pins pnpm 9.9.0 and requires Node 20. Turbo 2.3.3 reads `turbo.json`, and `.npmrc` selects the hoisted linker.                                              |
| Browser         | Vite 6.0.6 builds the desktop renderer, web app, and two iframe apps. The web app uses Storybook 8 with Vite. The OAuth app is a static redirect.                                   |
| Desktop         | Electron 33.2.1 loads the main process and preload copied from `apps/desktop/public/`. electron-builder 25.1.8 packages the app using `apps/desktop/electron-builder.yml`.          |
| Mobile          | Expo 52 and React Native 0.76 use Metro. The app defines its resolver in `apps/mobile/metro.config.js`.                                                                             |
| Shared packages | tsup 8 builds CommonJS and ESM outputs. `packages/typescript-config/tsconfig.json` uses TypeScript's `Bundler` resolution and checks source without emitting JavaScript.            |
| Tests and lint  | Jest 29 and Babel run unit tests. Mobile uses Jest Expo. Cucumber and Playwright run desktop end-to-end tests. ESLint 8 uses legacy config files, and Prettier 3 checks formatting. |

## Where ESM fits

- Vite already builds browser code from ESM. The web and iframe packages declare `"type": "module"`. The desktop Vite config uses `.mts` so it can run as ESM without changing how Electron loads the desktop package.
- Electron 33 supports an ESM main process. `apps/desktop/public/electron.js` enables the renderer sandbox and context isolation. Electron does not support ESM imports in that sandboxed preload. Keep `apps/desktop/public/preload.js` in CommonJS and leave the sandbox enabled.
- Jest 29 has experimental native ESM support. Umami currently uses Babel to transform tests to CommonJS and uses Jest-specific mocks. Try Vitest on one package before changing the shared config. Cucumber uses `ts-node/register` to load TypeScript steps through CommonJS. Migrate that loader separately.
- Metro can bundle ESM source, but `apps/mobile/metro.config.js` calls `require.resolve("@maroni/crypto/react-native")` to resolve the CommonJS build of mobile crypto. Keep that export until Android and iOS both work with a replacement resolver.
- Ledger WebUSB 6.27.1 publishes both CommonJS and ESM entry points. Vite can bundle it. Check which entry Node and Metro resolve, and test signing with a Ledger device before changing those imports.
- Shared packages under `packages/` expose both `import` and `require` entries. TypeScript can select source through the `@maroni/source` condition. That condition does not change what Jest, Node, or Metro load by default. Remove each CommonJS export only after its consumers stop using it.

## Migration phases

1. Give the desktop Vite config a `.mts` extension, add the missing multisig build tasks, and check unsigned Debian packaging in CI.
2. Align local development and CI on Node 22 after PR #2 changes the Node requirement. Keep the pnpm pin consistent with the workflows.
3. Separate or consolidate Turbo's `build` and `build:quick` tasks. They both write to `dist/`. Check the workspace dependencies and run tests from a clean tree without a prior build.
4. Pilot Vitest on `@maroni/utils`. Compare mocks and coverage with Jest before migrating other packages. Keep Jest Expo for mobile. Replace Cucumber's TypeScript loader separately.
5. Move the Electron main process to `.mjs`. Run the Debian packaging check and launch the packaged app to verify startup, the preload bridge, and deep links. Keep the sandboxed preload in CommonJS.
6. Move to ESLint 9 flat config and upgrade its plugins together. Upgrade Vite, tsup, Electron, and Expo separately so each upgrade has its own checks.

## What the Debian package check covers

`.github/workflows/desktop-deb.yaml` builds the desktop app and assembles an unsigned `.deb` without publishing it. `dpkg-deb --info` reads the package metadata. The check does not sign or install the package and does not launch the app.
