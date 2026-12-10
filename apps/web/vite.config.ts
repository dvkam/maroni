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

// These libraries only `require("crypto")` as a fallback for runtimes without Web Crypto
// (`crypto.getRandomValues`), which never applies in the browsers this app supports. If it did, each
// of them throws instead of falling back to an insecure source. Bundling the branch anyway pulls in
// the whole `crypto` polyfill (crypto-browserify, browserify-sign, asn1.js, public-encrypt, ...),
// which otherwise landed in the entry chunk because of crypto-js.
const nodeCryptoFallbacks = [
  {
    file: /[\\/]node_modules[\\/]crypto-js[\\/]core\.js$/,
    fallback: "crypto = require('crypto');",
    replacement: "crypto = undefined;",
  },
  {
    file: /[\\/]node_modules[\\/](?:.+[\\/])?@stablelib[\\/]random[\\/]lib[\\/]source[\\/]node\.js$/,
    fallback: 'const nodeCrypto = require("crypto");',
    replacement: "const nodeCrypto = undefined;",
  },
  {
    file: /[\\/]node_modules[\\/]brorand[\\/]index\.js$/,
    fallback: "var crypto = require('crypto');",
    replacement: "var crypto = {};",
  },
];

const dropNodeCryptoFallbacks = (): Plugin => ({
  name: "drop-node-crypto-fallbacks",
  apply: "build",
  enforce: "pre",
  transform(code, id) {
    const entry = nodeCryptoFallbacks.find(({ file }) => file.test(id));
    if (!entry) return;
    if (!code.includes(entry.fallback)) {
      this.error(`${id} no longer contains ${entry.fallback}; update drop-node-crypto-fallbacks`);
    }
    return { code: code.replace(entry.fallback, entry.replacement), map: null };
  },
});

const OMITTED_BIP39_WORDLIST = "\0omitted-bip39-wordlist";

// bip39 tries to require every wordlist in try/catch and documents that bundles may drop the ones
// they don't need. The app only accepts English mnemonics (validateMnemonic's default wordlist and
// the autocomplete's "EN" list), so the other nine lists are replaced by a module that throws.
const englishOnlyBip39 = (): Plugin => ({
  name: "english-only-bip39-wordlists",
  apply: "build",
  enforce: "pre",
  resolveId(source, importer) {
    if (
      importer &&
      /[\\/]bip39[\\/]src[\\/]_wordlists\.js$/.test(importer) &&
      /^\.\/wordlists\/(?!english\.json$)[\w-]+\.json$/.test(source)
    ) {
      // One module per wordlist: a shared module would throw only on its first require.
      // (The id must not end in ".json", or the JSON plugin would try to parse it.)
      return `${OMITTED_BIP39_WORDLIST}:${source.slice("./wordlists/".length, -".json".length)}`;
    }
    return null;
  },
  load(id) {
    if (id.startsWith(`${OMITTED_BIP39_WORDLIST}:`)) {
      return 'throw new Error("This bip39 wordlist is not bundled");';
    }
    return null;
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    conditions: ["@maroni/source", ...defaultClientConditions],
  },
  plugins: [
    dropNodeCryptoFallbacks(),
    englishOnlyBip39(),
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
