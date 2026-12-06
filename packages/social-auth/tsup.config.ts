import { defineConfig } from "tsup";

export default defineConfig({
  dts: true,
  entry: ["src/index.ts"],
  clean: true,
  format: ["cjs", "esm"],
  esbuildOptions(options, { format }) {
    if (format === "cjs") {
      options.supported = { ...options.supported, "dynamic-import": false };
    }
  },
});
