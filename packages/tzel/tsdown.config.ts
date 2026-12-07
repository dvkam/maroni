import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  entry: { index: "src/index.ts", ui: "src/ui/index.ts" },
  copy: { from: "src/ui/tzel.css", rename: "ui.css" },
});
