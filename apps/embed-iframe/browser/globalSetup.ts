import { join } from "node:path";

import { build, defaultClientConditions } from "vite";

import { APP_DIR, GHOSTNET_BUILD, HOST_BUILD, HOST_DIR, MAINNET_BUILD } from "./paths";

// The iframe is built exactly as its deployment builds it, from the dist folders of its workspace
// dependencies (build them first: turbo run build --filter=@maroni/embed-iframe^...). The host
// page takes @maroni/embed from source, so an edit to the SDK is exercised without a rebuild.
const buildIframe = async (outDir: string, environment: string | undefined) => {
  if (environment === undefined) {
    delete process.env["VITE_EMBED_ENVIRONMENT"];
  } else {
    process.env["VITE_EMBED_ENVIRONMENT"] = environment;
  }
  await build({
    root: APP_DIR,
    configFile: join(APP_DIR, "vite.config.ts"),
    logLevel: "warn",
    build: { outDir, emptyOutDir: true },
  });
};

export default async function globalSetup() {
  const previous = process.env["VITE_EMBED_ENVIRONMENT"];
  try {
    await buildIframe(GHOSTNET_BUILD, undefined);
    await buildIframe(MAINNET_BUILD, "mainnet");
  } finally {
    if (previous === undefined) {
      delete process.env["VITE_EMBED_ENVIRONMENT"];
    } else {
      process.env["VITE_EMBED_ENVIRONMENT"] = previous;
    }
  }
  await build({
    root: HOST_DIR,
    configFile: false,
    base: "./",
    logLevel: "warn",
    resolve: { conditions: ["@maroni/source", ...defaultClientConditions] },
    build: { outDir: HOST_BUILD, emptyOutDir: true, minify: false },
  });
}
