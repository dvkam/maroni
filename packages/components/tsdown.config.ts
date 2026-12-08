import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  entry: { index: "src/index.ts", ui: "src/ui/index.ts", etherlink: "src/etherlink/index.tsx" },
  outputOptions: { dynamicImportInCjs: false },
  css: {
    fileName: "ui.css",
    minify: true,
    modules: { generateScopedName: "maroni_[local]_[hash]" },
  },
});
