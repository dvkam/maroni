import { readFileSync } from "node:fs";
import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { type AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";

import { HOST_BUILD, OAUTH_REDIRECT_HTML } from "./paths";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

// The headers Vercel adds to every response of a deployment, read from its vercel.json.
export const readVercelHeaders = (file: string): Record<string, string> => {
  const config = JSON.parse(readFileSync(file, "utf8")) as {
    headers?: { source: string; headers: { key: string; value: string }[] }[];
  };
  const headers: Record<string, string> = {};
  for (const rule of config.headers ?? []) {
    if (rule.source !== "/(.*)") {
      throw new Error(`${file}: only the catch-all header source is modelled, got ${rule.source}`);
    }
    for (const { key, value } of rule.headers) {
      headers[key] = value;
    }
  }
  if (headers["Content-Security-Policy"] === undefined) {
    throw new Error(`${file}: no Content-Security-Policy header`);
  }
  return headers;
};

export const withoutDirective = (headers: Record<string, string>, directive: string) => {
  const csp = headers["Content-Security-Policy"]!.split(";")
    .map(part => part.trim())
    .filter(part => part !== "" && !part.startsWith(`${directive} `))
    .join("; ");
  return { ...headers, "Content-Security-Policy": csp };
};

// redirect.html loads its base64url and BroadcastChannel helpers from scripts.toruswallet.io with
// SRI. The tests never leave loopback, so that one tag is swapped for a local stand-in and the
// allowlist is set to the test's own origins. Everything else in the page runs unchanged.
const TORUS_SCRIPT_TAG =
  /<script\s+src="https:\/\/scripts\.toruswallet\.io\/broadcastChannel_[^"]+"[^>]*><\/script>/g;
const ALLOWLIST_LITERAL = /const ALLOWED_EXACT_ORIGINS = new Set\(\[[^\]]*\]\);/g;

const replaceOnce = (source: string, pattern: RegExp, replacement: string, what: string) => {
  const matches = source.match(pattern)?.length ?? 0;
  if (matches !== 1) {
    throw new Error(`redirect.html: expected exactly one ${what}, found ${matches}`);
  }
  return source.replace(pattern, replacement);
};

export const redirectPageAllowing = (allowedOrigins: string[]) => {
  const page = readFileSync(OAUTH_REDIRECT_HTML, "utf8");
  const withStub = replaceOnce(
    page,
    TORUS_SCRIPT_TAG,
    '<script src="/__test/torus-libs.js"></script>',
    "toruswallet script tag"
  );
  return replaceOnce(
    withStub,
    ALLOWLIST_LITERAL,
    `const ALLOWED_EXACT_ORIGINS = new Set(${JSON.stringify(allowedOrigins)});`,
    "ALLOWED_EXACT_ORIGINS literal"
  );
};

const TORUS_STUB = `
window.base64urlLib = {
  decode: value => {
    let base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4 !== 0) base64 += "=";
    return atob(base64);
  },
};
window.broadcastChannelLib = {
  BroadcastChannel: class {
    postMessage() { return Promise.resolve(); }
    close() {}
  },
};
`;

const FIXED_ROUTES: Record<string, { body: string; type: string }> = {
  "/__test/blank.html": { body: "<!doctype html><title>blank</title>", type: ".html" },
  "/__test/probe.js": { body: "window.__probeRan = true;", type: ".js" },
  "/__test/evil.js": { body: "window.__evilRan = true;", type: ".js" },
  "/__test/torus-libs.js": { body: TORUS_STUB, type: ".js" },
};

export interface SiteOptions {
  hostname: string;
  // Static build served at "/" with `headers` on every response, as its deployment would.
  root?: string;
  headers?: Record<string, string>;
  // Serves apps/oauth/public/redirect.html at /redirect.html with this allowlist.
  oauthAllowedOrigins?: string[];
}

export interface Site {
  origin: string;
  url: (path: string) => string;
  requests: string[];
  close: () => Promise<void>;
}

const resolveStatic = (root: string, pathname: string) => {
  const relative = normalize(decodeURIComponent(pathname === "/" ? "/index.html" : pathname));
  const file = join(root, relative);
  return file.startsWith(root + sep) ? file : null;
};

const send = (res: ServerResponse, status: number, body: string | Buffer, type: string) => {
  res.writeHead(status, { "Content-Type": CONTENT_TYPES[type] ?? "application/octet-stream" });
  res.end(body);
};

export const startSite = async (options: SiteOptions): Promise<Site> => {
  const requests: string[] = [];
  const handle = (req: IncomingMessage, res: ServerResponse) => {
    const { pathname } = new URL(req.url ?? "/", "http://placeholder");
    requests.push(`${req.method} ${pathname}`);
    const fixed = FIXED_ROUTES[pathname];
    if (fixed !== undefined) {
      return send(res, 200, fixed.body, fixed.type);
    }
    if (pathname === "/redirect.html" && options.oauthAllowedOrigins !== undefined) {
      return send(res, 200, redirectPageAllowing(options.oauthAllowedOrigins), ".html");
    }
    const [root, headers] = pathname.startsWith("/__test/host/")
      ? [HOST_BUILD, {}]
      : [options.root, options.headers ?? {}];
    const file =
      root === undefined
        ? null
        : resolveStatic(root, pathname.replace(/^\/__test\/host(?=\/)/, ""));
    if (file === null) {
      return send(res, 404, "not found", ".txt");
    }
    try {
      const body = readFileSync(file);
      for (const [key, value] of Object.entries(headers)) {
        res.setHeader(key, value);
      }
      return send(res, 200, body, extname(file));
    } catch {
      return send(res, 404, "not found", ".txt");
    }
  };
  const server: Server = createServer(handle);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://${options.hostname}:${port}`;
  return {
    origin,
    url: path => `${origin}${path}`,
    requests,
    close: () => new Promise(resolve => server.close(() => resolve())),
  };
};
