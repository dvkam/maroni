import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

// Guards the headers Vercel sends for the hosted web wallet (apps/web/vercel.json), so the
// policy cannot silently get looser or fall behind the hosts the code talks to.
// vercel.json only affects the hosted site: the Vite dev server, `vite preview`, GitHub Pages and
// the desktop app (built separately from apps/desktop) do not send these headers.

const webRoot = join(import.meta.dirname, "..");
const repoRoot = join(webRoot, "../..");

type HeaderRule = { source: string; headers: { key: string; value: string }[] };
const vercel = JSON.parse(readFileSync(join(webRoot, "vercel.json"), "utf8")) as {
  headers?: HeaderRule[];
};

const headers = new Map(
  (vercel.headers ?? [])
    .filter(rule => rule.source === "/(.*)")
    .flatMap(rule => rule.headers)
    .map(({ key, value }) => [key.toLowerCase(), value] as const)
);

const cspDirectives = (headers.get("content-security-policy") ?? "")
  .split(";")
  .map(part => part.trim().split(/\s+/))
  .flatMap(([name, ...sources]) =>
    name === undefined || name === "" ? [] : [[name.toLowerCase(), sources] as const]
  );
const csp = new Map(cspDirectives);
const sources = (directive: string) => csp.get(directive) ?? csp.get("default-src") ?? [];

const isSchemeSource = (source: string) => /^[a-z][a-z0-9+.-]*:$/i.test(source);

// Minimal CSP source-expression matcher for absolute cross-origin URLs.
const sourceMatches = (source: string, url: URL) => {
  if (source === "*") {
    return !["data:", "blob:"].includes(url.protocol);
  }
  if (isSchemeSource(source)) {
    // CSP3: "http:" also matches https, "ws:" also matches wss.
    return (
      source === url.protocol ||
      (source === "http:" && url.protocol === "https:") ||
      (source === "ws:" && url.protocol === "wss:")
    );
  }
  const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([^:/']+)(?::(\d+|\*))?/i.exec(source);
  if (!match) {
    return false;
  }
  const [, scheme, wildcard, host = "", port] = match;
  const schemeOk =
    scheme === undefined
      ? ["https:", "wss:"].includes(url.protocol)
      : `${scheme}:` === url.protocol;
  const portOk = port === undefined || port === "*" || port === url.port;
  const hostOk = wildcard === undefined ? url.hostname === host : url.hostname.endsWith(`.${host}`);
  return schemeOk && portOk && hostOk;
};
const allows = (directive: string, url: string) =>
  sources(directive).some(source => sourceMatches(source, new URL(url)));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : sourceFiles(path);
    }
    return /\.(ts|tsx|json)$/.test(entry.name) &&
      !/\.(test|spec|stories)\.|setupTests|testUtils|\/(mocks?|fixtures)\//.test(path)
      ? [path]
      : [];
  });

describe("web security headers (apps/web/vercel.json)", () => {
  it("sends the full header set on every path", () => {
    expect([...headers.keys()].sort()).toEqual([
      "content-security-policy",
      "permissions-policy",
      "referrer-policy",
      "strict-transport-security",
      "x-content-type-options",
      "x-frame-options",
    ]);
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    const maxAge = /^max-age=(\d+)/.exec(headers.get("strict-transport-security") ?? "")?.[1];
    expect(Number(maxAge)).toBeGreaterThanOrEqual(31536000);
  });

  it("enforces the CSP rather than only reporting it", () => {
    expect(headers.has("content-security-policy-report-only")).toBe(false);
    expect(cspDirectives.length).toBeGreaterThan(0);
    // Browsers ignore a repeated directive after its first occurrence.
    expect(csp.size).toBe(cspDirectives.length);
  });

  it("refuses to be framed by any site", () => {
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
  });

  it("keeps the script, plugin, base and form directives strict", () => {
    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'none'"]);
    expect(csp.get("form-action")).toEqual(["'none'"]);
    // Only 'self': no inline code, no eval, no wasm eval, no third-party or scheme-wide sources.
    // Known and accepted limitation: the NFT video player (react-player 2.16.0, FilePlayer) loads
    // its HLS, DASH and FLV decoders from a CDN, which this blocks. NFTs whose media URL ends in
    // .m3u8, .mpd or .flv therefore do not play on web; plain mp4/webm files (for example over
    // IPFS) still play. The desktop app has the same restriction. Do not allow CDN hosts here to
    // change that without the owner's decision.
    expect(sources("script-src")).toEqual(["'self'"]);
    expect(csp.has("script-src-elem")).toBe(false);
    expect(csp.has("script-src-attr")).toBe(false);
    expect(csp.get("worker-src")).toEqual(["'self'"]);
  });

  it("never allows plain-http or wildcard sources", () => {
    const loose = [...csp].flatMap(([directive, list]) =>
      list
        .filter(source => ["*", "http:", "ws:"].includes(source) || source.startsWith("http://"))
        .map(source => `${directive} ${source}`)
    );
    expect(loose).toEqual([]);
  });

  it("only grants the browser features the wallet uses", () => {
    const policy = new Map(
      (headers.get("permissions-policy") ?? "").split(",").map(entry => {
        const [feature = "", allowlist = ""] = entry.trim().split("=");
        return [feature, allowlist] as const;
      })
    );
    // Ledger over WebUSB, copy/paste of addresses and seed phrases, fullscreen NFT video.
    expect(policy.get("usb")).toBe("(self)");
    expect(policy.get("clipboard-read")).toBe("(self)");
    expect(policy.get("clipboard-write")).toBe("(self)");
    expect(policy.get("fullscreen")).toBe("(self)");
    const granted = [...policy].filter(([, allowlist]) => allowlist !== "()").map(([f]) => f);
    expect(granted.sort()).toEqual(["clipboard-read", "clipboard-write", "fullscreen", "usb"]);
    const denied = ["camera", "microphone", "geolocation", "payment", "hid", "serial"];
    expect(denied.filter(feature => policy.get(feature) !== "()")).toEqual([]);
  });

  it("keeps index.html free of inline scripts and inline handlers", () => {
    const html = readFileSync(join(webRoot, "index.html"), "utf8");
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter(([, , body = ""]) => body.trim() !== "")).toEqual([]);
    expect(scripts.filter(([, attributes = ""]) => !/\bsrc="\/[^/]/.test(attributes))).toEqual([]);
    expect(html).not.toMatch(/\son[a-z]+=/i);
  });

  it("covers every font host in fonts.css", () => {
    const css = readFileSync(join(webRoot, "src/fonts.css"), "utf8");
    const urls = [...css.matchAll(/url\((["']?)(https?:\/\/[^)"']+)\1\)/g)].map(
      ([, , url = ""]) => url
    );
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter(url => !allows("font-src", url))).toEqual([]);
  });

  it("covers every literal host the web app and its packages connect to", () => {
    const files = [
      ...sourceFiles(join(webRoot, "src")),
      ...readdirSync(join(repoRoot, "packages"), { withFileTypes: true })
        // test-utils only ships fixtures for tests.
        .filter(entry => entry.isDirectory() && entry.name !== "test-utils")
        .flatMap(entry => {
          try {
            return sourceFiles(join(repoRoot, "packages", entry.name, "src"));
          } catch {
            return [];
          }
        }),
    ];
    const blocked = files.flatMap(file =>
      [
        ...readFileSync(file, "utf8").matchAll(
          /\b(?:https?|wss?):\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?/gi
        ),
      ]
        .map(([url]) => url)
        // XML namespaces in SVG markup are identifiers, not requests.
        .filter(url => url !== "http://www.w3.org" && !allows("connect-src", url))
        .map(url => `${relative(repoRoot, file)}: ${url}`)
    );
    expect(blocked).toEqual([]);
    // Reads every source file in apps/web and packages; slow file systems need more than 5s.
  }, 30_000);
});
