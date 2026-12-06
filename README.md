<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/maroni-wordmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/maroni-wordmark.svg" />
    <img src="assets/maroni-wordmark.svg" alt="Maroni" width="280" />
  </picture>
</p>

Maroni is a Tezos wallet forked from Umami. The desktop app uses Electron, the web app uses Vite, and the mobile app uses Expo. The apps share wallet and Tezos code in `packages/`.

Use the Node.js version range in [`package.json`](package.json). From the workspace root, run `pnpm install`, then start an app:

| App                     | Command             |
| ----------------------- | ------------------- |
| [Desktop](apps/desktop) | `pnpm dev:desktop`  |
| Web                     | `pnpm dev:web`      |
| [Mobile](apps/mobile)   | `pnpm start:mobile` |

Run one workspace's tests with `pnpm exec turbo test --filter=@maroni/<workspace>`. Turbo builds that workspace's dependencies first.
