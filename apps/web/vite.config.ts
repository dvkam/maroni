import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig, type Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import sri from "vite-plugin-sri";
import svgr from "vite-plugin-svgr";

// Hoisting leaves byte-identical copies of some packages nested under several dependants (for
// example one bignumber.js 10.0.2 per @taquito package). Point every importer at one copy.
const dedupedPackages = new Map([
  ["bn.js", "lib/bn.js"],
  ["bignumber.js", "dist/bignumber.mjs"],
]);

const dedupeIdenticalPackages = (): Plugin => {
  const canonical = new Map<string, string>();
  const resolvedIds = new Map<string, string>();

  return {
    name: "dedupe-identical-packages",
    apply: "build",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const entryFile = dedupedPackages.get(source);
      if (!entryFile) return;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const suffix = `/node_modules/${source}/${entryFile}`;
      if (!resolved || resolved.external || !resolved.id.endsWith(suffix)) return;
      const { id } = resolved;
      if (!resolvedIds.has(id)) {
        const key = createHash("sha256")
          .update(readFileSync(id))
          .update(readFileSync(resolve(id.slice(0, -entryFile.length), "package.json")))
          .digest("hex");
        if (!canonical.has(key)) canonical.set(key, id);
        resolvedIds.set(id, canonical.get(key)!);
      }
      return { ...resolved, id: resolvedIds.get(id)! };
    },
  };
};

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    conditions: ["@maroni/source", ...defaultClientConditions],
  },
  plugins: [
    dedupeIdenticalPackages(),
    react({ compiler: true }),
    svgr({
      include: "**/*.svg",
      svgrOptions: {
        plugins: ["@svgr/plugin-svgo", "@svgr/plugin-jsx"],
        prettier: false,
        titleProp: true,
        svgo: true,
        svgoConfig: {
          plugins: [
            {
              name: "preset-default",
              params: {
                overrides: { removeViewBox: false },
              },
            },
          ],
        },
      },
    }),
    nodePolyfills({
      include: ["stream", "util", "crypto", "vm"],
      globals: {
        Buffer: true,
      },
    }),
    sri(),
  ],
  build: {
    emptyOutDir: false,
  },
});
