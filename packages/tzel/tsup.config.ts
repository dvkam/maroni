import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    ui: "src/ui/index.ts",
  },
  clean: true,
  format: ["cjs", "esm"],
  external: ["react", "react-dom"],
  async onSuccess() {
    const distDir = resolve(process.cwd(), "dist");
    mkdirSync(distDir, { recursive: true });
    copyFileSync(resolve(process.cwd(), "src/ui/tzel.css"), resolve(distDir, "ui.css"));
  },
});
