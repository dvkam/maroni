// Serves the production build of the web app the way its Vercel deployment does: every response
// carries the headers of apps/web/vercel.json (the Content-Security-Policy among them), and a
// path that is not a file of the build is answered with the app's index page, as its catch-all
// rewrite to "/" does. `vite preview` sends none of these headers, so the suite would not notice
// a change that the production CSP blocks. Playwright starts this file through `webServer`.
import { readFile, stat } from "node:fs/promises";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    root: { type: "string" },
    config: { type: "string" },
    host: { type: "string", default: "127.0.0.1" },
    port: { type: "string" },
  },
});
if (values.root === undefined || values.port === undefined) {
  throw new Error("Usage: node serve-dist.ts --root <dist> [--config <vercel.json>] --port <port>");
}
const root = resolve(values.root);
const port = Number(values.port);

type VercelConfig = {
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  rewrites?: { source: string; destination: string }[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const readConfig = async (file: string): Promise<VercelConfig> => {
  const config: unknown = JSON.parse(await readFile(file, "utf8"));
  if (!isRecord(config)) {
    throw new Error(`${file}: expected a JSON object`);
  }
  return config;
};

// Only the rules apps/web/vercel.json uses today are modelled: one header rule and one rewrite,
// both for every path. Anything else stops the server, so a new rule is not silently ignored.
const headersOf = (file: string, config: VercelConfig) => {
  const headers = new Map<string, string>();
  for (const rule of config.headers ?? []) {
    if (rule.source !== "/(.*)") {
      throw new Error(`${file}: only the catch-all header source is modelled`);
    }
    for (const { key, value } of rule.headers) {
      headers.set(key, value);
    }
  }
  if (!headers.has("Content-Security-Policy")) {
    throw new Error(`${file}: no Content-Security-Policy header`);
  }
  const rewrites = config.rewrites ?? [];
  if (rewrites.length !== 1 || rewrites[0]?.source !== "/(.*)" || rewrites[0].destination !== "/") {
    throw new Error(`${file}: only the catch-all rewrite to "/" is modelled`);
  }
  return headers;
};

// Without a configuration the files are served with no headers of their own, as the desktop
// app's renderer loads them from disk; its Content-Security-Policy is a meta tag in its HTML.
const headers =
  values.config === undefined
    ? new Map<string, string>()
    : headersOf(values.config, await readConfig(values.config));

const CONTENT_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".gif", "image/gif"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
  [".txt", "text/plain; charset=utf-8"],
  [".wasm", "application/wasm"],
]);

const isFile = async (file: string) => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

// Vercel looks for a file first and applies the rewrite only when there is none.
const fileFor = async (pathname: string) => {
  const relative = normalize(decodeURIComponent(pathname));
  const file = join(root, relative);
  if (file.startsWith(root + sep) && (await isFile(file))) {
    return file;
  }
  return join(root, "index.html");
};

const handle = async (request: IncomingMessage, response: ServerResponse) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }
  const { pathname } = new URL(request.url ?? "/", "http://placeholder");
  const file = await fileFor(pathname);
  const body = await readFile(file);
  for (const [key, value] of headers) {
    response.setHeader(key, value);
  }
  response.writeHead(200, {
    "Content-Type": CONTENT_TYPES.get(extname(file)) ?? "application/octet-stream",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  response.end(request.method === "HEAD" ? undefined : body);
};

const server = createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    console.error(error);
    response.writeHead(500);
    response.end();
  });
});
server.listen(port, values.host, () => {
  console.log(`Serving ${root} on http://${values.host}:${port}`);
});
