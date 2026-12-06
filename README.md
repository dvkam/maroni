<h1><img src="assets/maroni-logo.png" alt="Maroni logo" width="36" height="36" align="center" /> Maroni</h1>

Maroni is a Tezos wallet forked from Umami. The desktop app uses Electron, the web app uses Vite, and the mobile app uses Expo. The apps share wallet and Tezos code in `packages/`.

Use the Node.js version range in [`package.json`](package.json). From the workspace root, run `pnpm install`, then start an app:

| App                     | Command             |
| ----------------------- | ------------------- |
| [Desktop](apps/desktop) | `pnpm dev:desktop`  |
| Web                     | `pnpm dev:web`      |
| [Mobile](apps/mobile)   | `pnpm start:mobile` |

Run one workspace's tests with `pnpm exec turbo test --filter=@umami/<workspace>`. Turbo builds that workspace's dependencies first.
