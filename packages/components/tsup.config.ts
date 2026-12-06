import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

import { transform } from "lightningcss";
import { defineConfig } from "tsup";

const cssModulesPlugin = {
  name: "umami-css-modules",
  setup(build: {
    onResolve: (
      options: { filter: RegExp; namespace?: string },
      cb: (args: { path: string; resolveDir: string }) => { path: string; namespace: string }
    ) => void;
    onLoad: (
      options: { filter: RegExp; namespace?: string },
      cb: (args: { path: string }) => { contents: string; loader: "js" }
    ) => void;
    onEnd: (cb: () => void) => void;
  }) {
    const cssChunks = new Map<string, string>();

    build.onResolve({ filter: /\.module\.css$/ }, args => ({
      path: `${resolve(args.resolveDir, args.path)}.jsmod`,
      namespace: "umami-css-module",
    }));

    build.onLoad({ filter: /.*/, namespace: "umami-css-module" }, args => {
      const realPath = args.path.replace(/\.jsmod$/, "");
      const source = readFileSync(realPath);
      const result = transform({
        filename: basename(realPath),
        code: source,
        minify: true,
        cssModules: {
          pattern: "umami_[local]_[hash]",
        },
      });
      const cssText = Buffer.from(result.code).toString("utf8");
      cssChunks.set(realPath, cssText);

      const mapping: Record<string, string> = {};
      if (result.exports) {
        for (const [key, value] of Object.entries(result.exports)) {
          mapping[key] = value.name;
        }
      }

      return {
        contents: `export default ${JSON.stringify(mapping)};`,
        loader: "js",
      };
    });

    build.onEnd(() => {
      if (cssChunks.size === 0) {
        return;
      }
      const combined = Array.from(cssChunks.values()).join("\n");
      const distDir = resolve(process.cwd(), "dist");
      mkdirSync(distDir, { recursive: true });
      writeFileSync(resolve(distDir, "ui.css"), combined, "utf8");
    });
  },
};

export default defineConfig({
  entry: {
    index: "src/index.ts",
    ui: "src/ui/index.ts",
  },
  clean: true,
  format: ["cjs", "esm"],
  esbuildPlugins: [cssModulesPlugin as never],
  esbuildOptions(options, { format }) {
    if (format === "cjs") {
      options.supported = { ...options.supported, "dynamic-import": false };
    }
  },
});
