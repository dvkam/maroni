import { defineConfig } from "oxfmt";

export default defineConfig({
  arrowParens: "avoid",
  trailingComma: "es5",
  ignorePatterns: [
    "**/.yarn/**",
    // oxfmt 0.81.0 does not yet parse TS 7.1 `declare module "*" with { type: "text" }` syntax.
    "tools/ts71-poc/src/import-attrs.d.ts",
  ],
});
