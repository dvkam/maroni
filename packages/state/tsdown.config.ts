import { defineConfig } from "tsdown";

import { packageConfig } from "../tsdown.config.mts";

export default defineConfig({
  ...packageConfig,
  deps: {
    // Resolve the storage helper's CommonJS default before apps consume either build format.
    alwaysBundle: ["redux-persist/lib/storage/createWebStorage"],
    onlyBundle: ["redux-persist"],
  },
  outputOptions: { dynamicImportInCjs: false },
});
