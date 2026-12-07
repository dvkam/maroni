import { fileURLToPath } from "node:url";

import { mergeConfig } from "vite";

import iframeConfig from "../embed-iframe/vite.config.ts";

export default mergeConfig(iframeConfig, {
  resolve: {
    alias: {
      "@maroni/embed-iframe": fileURLToPath(new URL("../embed-iframe", import.meta.url)),
    },
  },
});
