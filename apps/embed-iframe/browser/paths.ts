import { fileURLToPath } from "node:url";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const APP_DIR = fromHere("..");
export const REPO_DIR = fromHere("../../..");
export const HOST_DIR = fromHere("./host");
export const BUILD_DIR = fromHere("../test-results/browser-build");
export const GHOSTNET_BUILD = `${BUILD_DIR}/ghostnet`;
export const MAINNET_BUILD = `${BUILD_DIR}/mainnet`;
export const HOST_BUILD = `${BUILD_DIR}/host`;
export const GHOSTNET_VERCEL_JSON = `${REPO_DIR}/apps/embed-iframe/vercel.json`;
export const MAINNET_VERCEL_JSON = `${REPO_DIR}/apps/embed-iframe-mainnet/vercel.json`;
export const OAUTH_REDIRECT_HTML = `${REPO_DIR}/apps/oauth/public/redirect.html`;
