import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  entry: ["src/index.ts", "src/fa2Tokens.ts"],
});
