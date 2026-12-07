import { defineConfig, type UserConfig } from "tsdown";

export const packageConfig = {
  cwd: process.cwd(),
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  fixedExtension: false,
  dts: false,
  target: "esnext",
  deps: { skipNodeModulesBundle: true },
} satisfies UserConfig;

export default defineConfig(packageConfig);
