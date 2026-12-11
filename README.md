<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/maroni-wordmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/maroni-wordmark.svg" />
    <img src="assets/maroni-wordmark.svg" alt="Maroni" width="280" />
  </picture>
</p>

Maroni is a Tezos wallet forked from Trilitech Umami. This monorepo contains the desktop, web, mobile, and embedded signing apps, plus the TypeScript packages they share.

## What Maroni provides

Maroni supports Tezos Mainnet, Shadownet, and custom RPC and TzKT endpoints across three client apps:

- Desktop app built with Electron and Vite for Linux, macOS, and Windows.
- Web app built with Vite, React 19, TanStack Router, TanStack Query, CSS Modules, and Base UI.
- Mobile app built with Expo, React Native, and React Native StyleSheet for Android and iOS.

Wallet capabilities include mnemonic seed phrases, encrypted secret keys, Ledger hardware signing, social login through Web3Auth, and multisig contracts. Users can send and receive tez, manage FA1.2 and FA2 tokens and NFTs, delegate and stake tez, execute contract calls, and connect to dApps over Beacon and WalletConnect.

## Repository layout

| Path                                                     | Package                        | Role                                                                   |
| -------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------- |
| [`apps/desktop`](apps/desktop)                           | `@maroni/desktop`              | Electron desktop wallet                                                |
| [`apps/web`](apps/web)                                   | `@maroni/web`                  | Vite web wallet                                                        |
| [`apps/mobile`](apps/mobile)                             | `@maroni/mobile`               | Expo and React Native mobile wallet                                    |
| [`apps/embed-iframe`](apps/embed-iframe)                 | `@maroni/embed-iframe`         | Embedded dApp signing iframe for testnets                              |
| [`apps/embed-iframe-mainnet`](apps/embed-iframe-mainnet) | `@maroni/embed-iframe-mainnet` | Embedded dApp signing iframe for Mainnet                               |
| [`apps/oauth`](apps/oauth)                               | `@maroni/oauth`                | Static OAuth redirect page for social login                            |
| [`apps/desktop-e2e`](apps/desktop-e2e)                   | `@maroni/desktop-e2e`          | Playwright end-to-end tests                                            |
| [`packages/`](packages)                                  | `@maroni/*`                    | Shared Tezos, TzKT, crypto, state, polling, multisig, and UI libraries |

## Prerequisites

- Node.js 24 or newer, matching `engines.node` in [`package.json`](package.json).
- pnpm 12.27.0, enabled with `corepack enable`.
- Python 3 on Linux if you build native Electron dependencies locally.
- Docker if you run the local Tezos sandbox end-to-end tests.
- Xcode for iOS builds or Android Studio for Android builds if you run the mobile app on a device or emulator.

Install workspace dependencies from the repository root:

```bash
pnpm install
```

## Local development

Start any app from the workspace root. Turborepo builds required internal packages before starting the app.

| Target              | Command                               |
| ------------------- | ------------------------------------- |
| Desktop renderer    | `pnpm dev:desktop`                    |
| Web app             | `pnpm dev:web`                        |
| Mobile Metro server | `pnpm start:mobile`                   |
| Web Storybook       | `pnpm --filter @maroni/web storybook` |

To launch the Electron shell against the desktop dev server, run `pnpm --filter @maroni/desktop electron:start` in a second terminal after `pnpm dev:desktop` is listening.

## Building from source

Build every package and app in the workspace:

```bash
pnpm run build
```

### Desktop installers

Build the desktop renderer and its workspace dependencies first:

```bash
pnpm exec turbo run build --filter=@maroni/desktop
```

Package an unsigned installer for your operating system. Electron Builder writes output files to `apps/desktop/dist/`.

Linux `.deb` package:

```bash
CI=false npm_config_python=/usr/bin/python3 pnpm --filter @maroni/desktop exec electron-builder --linux deb --publish never
```

Linux `.deb` and `.rpm` packages:

```bash
CI=false npm_config_python=/usr/bin/python3 pnpm --filter @maroni/desktop exec electron-builder --linux --publish never
```

macOS unsigned `.dmg` installers for Apple Silicon and Intel:

```bash
CI=false CSC_IDENTITY_AUTO_DISCOVERY=false pnpm --filter @maroni/desktop exec electron-builder --mac dmg --arm64 --x64 --publish never
```

Windows `.appx` package on Windows:

```bash
pnpm --filter @maroni/desktop exec electron-builder --win --publish never
```

### Desktop releases

Two workflows publish desktop releases on GitHub:

- [`release.yaml`](.github/workflows/release.yaml) runs when a stable tag such as `v1.2.3` is pushed. Nightly tags do not start it.
- [`desktop-nightly.yaml`](.github/workflows/desktop-nightly.yaml) publishes a nightly prerelease of `main`. It runs every night and can be started by hand; a real run must start from `main`. It builds unsigned installers for Linux (`.deb`), macOS (`.dmg` and `.zip` for Apple Silicon and Intel) and Windows (NSIS `.exe`), checks that each packaged app contains its native database binary, and publishes nothing unless all three platforms built. The release job creates a draft prerelease that is never marked as the latest release, uploads the installers, the `nightly` update channel files and `SHA256SUMS.txt`, and publishes the draft last.

A nightly is versioned `<base>-nightly.<YYYYMMDD>.<run number>` and tagged `v<version>`. The base is the version in `apps/desktop/package.json`, or the patch after the highest stable tag when one at or above that version exists, so nightlies always sort above the last stable release. [`scripts/nightly-version.mjs`](scripts/nightly-version.mjs) computes it and refuses a version that is not newer than the last nightly; its tests run with `node --test scripts/nightly-version.test.mjs` and in the workflow.

The release notes start with a short note for testers, then the highlights from [`release-notes/`](release-notes/README.md) that were added or changed since the previous nightly, then GitHub's generated list of changes. Tick `dry_run` to build without creating a tag or release: the installers and the assembled notes stay as workflow artifacts, and the notes are shown in the run summary.

The timer starts the workflow at 02:17 UTC every night, always with the workflow file as it is on `main`. GitHub may start a scheduled run late, or skip it when its runners are very busy, and in a public repository it disables scheduled workflows after 60 days without activity in the repository; re-enable it with "Enable workflow" on the workflow's page in the Actions tab, or `gh workflow enable desktop-nightly.yaml`. A scheduled run first decides whether a nightly is due: it builds when there is no nightly yet or when the newest nightly tag points to a commit other than the one `main` is at, and otherwise ends green without building. To pause scheduled nightlies, set the repository variable `NIGHTLY_PAUSED` to `true` (Settings, Secrets and variables, Actions, Variables; any value other than `false` pauses); delete it or set it to `false` to resume. The run summary of every run says why it builds or skips.

To start a nightly by hand, choose `Run workflow` on the `Publish desktop nightly` page in the Actions tab, or run `gh workflow run desktop-nightly.yaml --ref main`. A run started by hand always builds, whether a nightly is due or paused, and with `dry_run` ticked (`-f dry_run=true`) it only builds, from any branch. After publishing, a real run deletes the nightly prereleases beyond the newest 14, together with their tags; it never touches stable releases, drafts or other tags. [`scripts/nightly-schedule.mjs`](scripts/nightly-schedule.mjs) holds both rules; its tests run with `node --test scripts/nightly-schedule.test.mjs` and in the workflow.

### Web app

Build the production web bundle into `apps/web/dist/`:

```bash
pnpm exec turbo run build --filter=@maroni/web
```

Preview the production bundle locally:

```bash
pnpm --filter @maroni/web preview
```

### Mobile app

Run the Expo development build on Android, iOS, or web:

```bash
pnpm --filter @maroni/mobile android
pnpm --filter @maroni/mobile ios
pnpm --filter @maroni/mobile web
```

### Embed iframe

Build the testnet or Mainnet embedded signing iframe:

```bash
pnpm exec turbo run build --filter=@maroni/embed-iframe
pnpm exec turbo run build --filter=@maroni/embed-iframe-mainnet
```

## Testing and checks

Run the full repository validation suite, including repository rules, TypeScript type checking, Oxlint, Oxfmt, and circular dependency checks:

```bash
pnpm run ci
```

Run all unit tests with Vitest:

```bash
pnpm run test
```

Run unit tests for one workspace package. Turborepo builds its dependencies first:

```bash
pnpm exec turbo test --filter=@maroni/<workspace>
```

Format and lint code locally:

```bash
pnpm run format
pnpm run lint
```

Run the web wire-byte budget check:

```bash
pnpm --filter @maroni/web check:wire-budget
```

Run desktop end-to-end tests against the local Docker Tezos sandbox and TzKT stack defined in [`docker-compose.yaml`](docker-compose.yaml):

```bash
pnpm run test:e2e
```

## License

Maroni is licensed under the MIT License. See [`LICENSE`](LICENSE) for the full text and copyright notices.
