// Builds the deployable OAuth redirect page. The origins that may receive OAuth results through
// window.opener.postMessage come from MARONI_OAUTH_ALLOWED_ORIGINS (comma or whitespace separated
// exact origins). There is no default: without the variable the build fails, and the unbuilt
// public/redirect.html refuses every request and says so.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ENV_NAME = "MARONI_OAUTH_ALLOWED_ORIGINS";
const TEMPLATE = fileURLToPath(new URL("../public/redirect.html", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../dist/", import.meta.url));
const EMPTY_ALLOWLIST = "const ALLOWED_EXACT_ORIGINS = new Set([]);";
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
// Hosts this fork does not control must never receive OAuth tokens from its redirect page.
const UPSTREAM_HOST = /umami|trili/i;

export const parseAllowedOrigins = raw => {
  const values = (raw ?? "").split(/[\s,]+/).filter(value => value !== "");
  if (values.length === 0) {
    throw new Error(
      `${ENV_NAME} is not set. List the exact origins (scheme://host[:port]) of the web apps that ` +
        "open this page for social sign-in, for example https://wallet.example.org."
    );
  }
  for (const value of values) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`${ENV_NAME}: ${value} is not a URL`);
    }
    if (url.origin !== value) {
      throw new Error(
        `${ENV_NAME}: ${value} must be an exact origin, without path or trailing slash`
      );
    }
    const local = url.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname);
    if (url.protocol !== "https:" && !local) {
      throw new Error(`${ENV_NAME}: ${value} must use https (http only for localhost)`);
    }
    if (UPSTREAM_HOST.test(url.hostname)) {
      throw new Error(`${ENV_NAME}: ${value} is an upstream host this deployment does not control`);
    }
  }
  return [...new Set(values)];
};

export const renderRedirectPage = (template, origins) => {
  const parts = template.split(EMPTY_ALLOWLIST);
  if (parts.length !== 2) {
    throw new Error(`public/redirect.html must contain "${EMPTY_ALLOWLIST}" exactly once`);
  }
  return parts.join(`const ALLOWED_EXACT_ORIGINS = new Set(${JSON.stringify(origins)});`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origins = parseAllowedOrigins(process.env[ENV_NAME]);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    `${OUT_DIR}redirect.html`,
    renderRedirectPage(readFileSync(TEMPLATE, "utf8"), origins)
  );
  console.log(`dist/redirect.html allows ${origins.join(", ")}`);
}
