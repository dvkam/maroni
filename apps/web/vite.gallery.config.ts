import { defineConfig, mergeConfig } from "vite";

import appConfig from "./vite.config";

// The screen gallery (gallery/) is built with the app's own configuration, from its own HTML
// entry and into its own directory. `vite build` never reads gallery/, so nothing of it reaches
// the app's build in dist/.
export default mergeConfig(
  appConfig,
  defineConfig({
    build: {
      outDir: "dist-gallery",
      emptyOutDir: true,
      rolldownOptions: { input: "gallery/index.html" },
    },
  })
);
