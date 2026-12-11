import { createRequire } from "node:module";

import type * as NavigationPolicyModule from "../../public/navigationPolicy.js";

// navigationPolicy.js is a CommonJS file shipped next to electron.js, so it is loaded through
// Node's own require (and therefore Node's URL parser), exactly as the Electron main process does.
const { appOriginOf, decideWindowOpen, hasAppOrigin, isNavigationAllowed, schemeForLog } =
  createRequire(import.meta.url)(
    "../../public/navigationPolicy.js"
  ) as typeof NavigationPolicyModule;

describe("decideWindowOpen", () => {
  it.each([
    ["https://tzkt.io/tz1abc", "https://tzkt.io/tz1abc"],
    ["https://tzkt.io/cycles?network=ghostnet#x", "https://tzkt.io/cycles?network=ghostnet#x"],
    ["HTTPS://TZKT.IO/Path", "https://tzkt.io/Path"],
    ["mailto:support@example.com", "mailto:support@example.com"],
    ["MAILTO:support@example.com?subject=a b", "mailto:support@example.com?subject=a%20b"],
    // starts with "https://" but the parsed URL differs from the raw string
    ["https://example.com\\@evil.example/", "https://example.com/@evil.example/"],
    ['https://example.com/" --flag', "https://example.com/%22%20--flag"],
  ])("never opens a window, hands %s to the OS as %s", (url, expected) => {
    expect(decideWindowOpen(url)).toEqual({ action: "deny", openExternal: expected });
  });

  it.each([
    "",
    "about:blank",
    "http://example.com/",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "file:///etc/passwd",
    "FILE:///C:/Windows/System32/calc.exe",
    "data:text/html,<script>alert(1)</script>",
    "blob:app://assets/0b6f",
    "app://assets/index.html",
    "app://other-host/index.html",
    "maroni://auth/?code=1",
    "umami://?type=tzip10&data=x",
    "https://user:pass@evil.example/",
    "https://wallet.example@evil.example/",
    "https://",
    "https://exa mple.com/",
    "smb://attacker/share",
    "ms-msdt:/id PCWDiagnostic /skip force",
    "search-ms:query=x&crumb=location:\\\\attacker\\share",
    "ms-settings:",
    "tel:+15555550100",
    "vbscript:msgbox(1)",
  ])("denies %j without handing it to the OS", url => {
    expect(decideWindowOpen(url)).toEqual({ action: "deny", openExternal: null });
  });

  it("denies non-string input", () => {
    expect(decideWindowOpen(undefined as unknown as string)).toEqual({
      action: "deny",
      openExternal: null,
    });
  });
});

describe("isNavigationAllowed", () => {
  describe("packaged app (app://assets)", () => {
    const appOrigin = appOriginOf("app://assets/index.html");

    it.each([
      "app://assets/index.html",
      "app://assets/",
      "app://assets/index.html#/home",
      "APP://assets/index.html",
    ])("allows %s", url => {
      expect(isNavigationAllowed(url, appOrigin)).toBe(true);
    });

    it.each([
      "",
      "about:blank",
      "app://other-host/index.html",
      "app://assets.evil.example/index.html",
      "app://user:pw@assets/index.html",
      "https://evil.example/",
      "https://assets/",
      "http://localhost:3000/",
      "file:///etc/passwd",
      "data:text/html,<h1>phish</h1>",
      "javascript:alert(1)",
      "smb://attacker/share",
      "ms-msdt:/id PCWDiagnostic",
      "maroni://auth/?code=1",
      "not a url",
    ])("blocks %j", url => {
      expect(isNavigationAllowed(url, appOrigin)).toBe(false);
    });
  });

  describe("dev server (http://localhost:3000)", () => {
    const appOrigin = appOriginOf("http://localhost:3000");

    it("allows the dev origin", () => {
      expect(isNavigationAllowed("http://localhost:3000/#/home", appOrigin)).toBe(true);
    });

    it.each([
      "http://localhost:3001/",
      "https://localhost:3000/",
      "http://localhost:3000.evil.example/",
      "http://127.0.0.1:3000/",
      "app://assets/index.html",
    ])("blocks %s", url => {
      expect(isNavigationAllowed(url, appOrigin)).toBe(false);
    });
  });

  it("rejects an app URL that does not parse", () => {
    expect(() => appOriginOf("not a url")).toThrow("App URL is not a valid URL");
  });
});

describe("hasAppOrigin", () => {
  const appOrigin = appOriginOf("app://assets/index.html");

  it("accepts the app's origin in each form Electron reports it", () => {
    // WebFrameMain.origin and the device permission handler's details.origin
    expect(hasAppOrigin("app://assets", appOrigin)).toBe(true);
    // requestingOrigin of the permission check handler
    expect(hasAppOrigin("app://assets/", appOrigin)).toBe(true);
    // details.requestingUrl of the permission request handler
    expect(hasAppOrigin("app://assets/index.html?smoke=1#/home", appOrigin)).toBe(true);
  });

  it("never matches the origin the URL app:///assets/index.html gives", () => {
    // Chromium loads that URL as app://assets/index.html; Node's parser reads an empty host.
    expect(appOriginOf("app:///assets/index.html")).not.toBe(appOrigin);
    expect(hasAppOrigin("app://assets", appOriginOf("app:///assets/index.html"))).toBe(false);
  });

  it.each(["null", "", "app://other-host", "https://assets", undefined, 42])(
    "refuses %j",
    origin => {
      expect(hasAppOrigin(origin, appOrigin)).toBe(false);
    }
  );
});

describe("schemeForLog", () => {
  it("keeps only the scheme of a blocked URL", () => {
    expect(schemeForLog("https://evil.example/?token=secret")).toBe("https:");
    expect(schemeForLog("not a url")).toBe("invalid-url");
  });
});
