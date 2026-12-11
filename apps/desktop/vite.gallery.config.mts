import { mergeConfig } from "vite";

import appConfig from "./vite.config.mjs";

// The screen gallery (gallery/) is built with the app's own configuration, from its own HTML
// entry and into its own directory. `vite build` never reads gallery/, so nothing of it reaches
// the renderer in build/ that electron-builder packages.
export default ({ mode }: { mode: "development" | "production" }) =>
  mergeConfig(appConfig({ mode }), {
    build: {
      outDir: "dist-gallery",
      emptyOutDir: true,
      rolldownOptions: { input: "gallery/index.html" },
    },
  });
