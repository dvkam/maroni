import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  // The subpath entries load without the root entry, which pulls in React testing libraries;
  // the Playwright suite in apps/web-e2e imports the seed phrases in plain Node.
  entry: ["src/index.ts", "src/fa2Tokens.ts", "src/mnemonic.ts"],
});
