import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  outputOptions: { dynamicImportInCjs: false },
});
