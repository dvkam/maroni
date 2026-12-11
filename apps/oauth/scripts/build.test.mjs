import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { parseAllowedOrigins, renderRedirectPage } from "./build.mjs";

const template = readFileSync(new URL("../public/redirect.html", import.meta.url), "utf8");

// Runs the page's inline script against a minimal window, as a browser would after an OAuth
// provider redirects to it with `state` naming the opener's origin.
const runPage = (page, redirectToOpener) => {
  const script = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.equal(script.length, 1, "redirect.html should have exactly one inline script");
  const state = Buffer.from(JSON.stringify({ instanceId: "test", redirectToOpener })).toString(
    "base64url"
  );
  const href = `https://oauth.example/redirect.html#state=${state}&id_token=SECRET`;
  const elements = {};
  const posted = [];
  const opened = [];
  const storage = { length: 0, getItem: () => null, setItem() {}, removeItem() {} };
  const window = {
    localStorage: storage,
    location: { href },
    opener: { postMessage: (message, targetOrigin) => posted.push({ message, targetOrigin }) },
    open: url => opened.push(url),
    close() {},
  };
  runInNewContext(script[0], {
    window,
    location: window.location,
    localStorage: storage,
    document: {
      getElementById: id => (elements[id] ??= { style: {} }),
      querySelector: () => ({ style: {} }),
    },
    URL,
    URLSearchParams,
    console: { log() {}, error() {} },
    setTimeout() {},
    base64urlLib: { decode: value => Buffer.from(value, "base64url").toString() },
    broadcastChannelLib: {
      BroadcastChannel: class {
        postMessage() {
          return Promise.resolve();
        }
        close() {}
      },
    },
  });
  return { posted, opened, notConfiguredShown: elements.notConfigured?.style.display === "block" };
};

describe("public/redirect.html", () => {
  it("names no upstream host", () => {
    const upstreamHosts = template.match(/[\w.-]*(?:umami|trili)[\w.-]*\.[a-z]{2,}\b/gi) ?? [];
    assert.deepEqual(upstreamHosts, []);
  });

  it("refuses every opener, visibly, while no origin is configured", () => {
    for (const origin of ["https://wallet.example", "http://localhost:5173", "app://assets"]) {
      const result = runPage(template, origin);
      assert.deepEqual(result, { posted: [], opened: [], notConfiguredShown: true }, origin);
    }
  });

  it("posts the result only to a configured opener origin", () => {
    const page = renderRedirectPage(template, ["https://wallet.example"]);

    const allowed = runPage(page, "https://wallet.example");
    assert.equal(allowed.posted.length, 1);
    assert.equal(allowed.posted[0].targetOrigin, "https://wallet.example");
    assert.equal(allowed.posted[0].message.data.hashParams.id_token, "SECRET");
    assert.equal(allowed.notConfiguredShown, false);

    for (const origin of [
      "https://evil.example",
      "https://wallet.example.evil.example",
      "http://localhost:5173",
      "https://wallet.example/path",
    ]) {
      assert.deepEqual(runPage(page, origin).posted, [], origin);
    }
  });
});

describe("parseAllowedOrigins", () => {
  it("fails when nothing is configured", () => {
    for (const raw of [undefined, "", " , "]) {
      assert.throws(() => parseAllowedOrigins(raw), /MARONI_OAUTH_ALLOWED_ORIGINS is not set/);
    }
  });

  it("accepts exact https origins and local http origins", () => {
    assert.deepEqual(
      parseAllowedOrigins("https://wallet.example, https://wallet.example http://localhost:5173"),
      ["https://wallet.example", "http://localhost:5173"]
    );
  });

  it("rejects anything that is not an exact origin this deployment controls", () => {
    for (const value of [
      "*",
      "wallet.example",
      "https://wallet.example/",
      "https://wallet.example/path",
      "https://user:pass@wallet.example",
      "http://wallet.example",
      "javascript:alert(1)",
      "https://umami-v2-web.vercel.app",
      "https://auth.umamiwallet.com",
      "https://app.trili.tech",
    ]) {
      assert.throws(() => parseAllowedOrigins(value), /MARONI_OAUTH_ALLOWED_ORIGINS/, value);
    }
  });
});

describe("renderRedirectPage", () => {
  it("fills the allowlist and nothing else", () => {
    const page = renderRedirectPage(template, ["https://wallet.example"]);
    assert.equal(
      page,
      template.replace(
        "const ALLOWED_EXACT_ORIGINS = new Set([]);",
        'const ALLOWED_EXACT_ORIGINS = new Set(["https://wallet.example"]);'
      )
    );
  });

  it("fails if the page no longer has the empty allowlist to fill", () => {
    assert.throws(
      () => renderRedirectPage("<html></html>", ["https://wallet.example"]),
      /exactly once/
    );
  });
});
