import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  entry: { index: "src/index.ts", "mobile/index": "src/mobile/index.ts" },
});
