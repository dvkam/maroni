// Deny-by-default navigation policy for the Electron main process.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/navigationPolicy.test.ts). electron.js wires it into
// setWindowOpenHandler, will-navigate and will-redirect.
const { URL } = require("node:url");

// Schemes the app may hand to the operating system through shell.openExternal.
// Everything else (file:, smb:, ms-msdt:, search-ms:, javascript:, data:, custom handlers, ...) is dropped.
const EXTERNAL_SCHEMES = ["https:", "mailto:"];

const parseUrl = rawUrl => {
  if (typeof rawUrl !== "string" || rawUrl === "") {
    return null;
  }
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
};

const hasCredentials = parsed => parsed.username !== "" || parsed.password !== "";

// Node reports origin "null" for non-special schemes such as app://, so compare scheme and host instead.
const originKey = parsed => `${parsed.protocol}//${parsed.host}`;

/**
 * Origin key of the URL the main window loads (app://assets or the dev server).
 *
 * @param {string} appUrl
 * @returns {string}
 */
const appOriginOf = appUrl => {
  const parsed = parseUrl(appUrl);
  if (!parsed) {
    throw new Error("App URL is not a valid URL");
  }
  return originKey(parsed);
};

/**
 * The URL to give to shell.openExternal, or null when it must not leave the app.
 * Returns the re-serialised URL, never the raw string the renderer supplied.
 *
 * @param {string} rawUrl
 * @returns {string | null}
 */
const externalUrlFor = rawUrl => {
  const parsed = parseUrl(rawUrl);
  if (!parsed || !EXTERNAL_SCHEMES.includes(parsed.protocol)) {
    return null;
  }
  if (parsed.protocol === "https:" && hasCredentials(parsed)) {
    // https://wallet.example@evil.example/ style links
    return null;
  }
  return parsed.href;
};

/**
 * Decision for webContents.setWindowOpenHandler. The app never needs a second Electron window:
 * links that open in a new tab go to the system browser or mail client, everything else is dropped.
 *
 * @param {string} rawUrl
 * @returns {{ action: "deny", openExternal: string | null }}
 */
const decideWindowOpen = rawUrl => ({ action: "deny", openExternal: externalUrlFor(rawUrl) });

/**
 * Whether a URL or a serialised origin belongs to the app's own origin. The one origin comparison of
 * the main process: navigation, IPC senders and permission requests all go through it.
 *
 * @param {unknown} rawUrl
 * @param {string} appOrigin value returned by appOriginOf
 * @returns {boolean}
 */
const hasAppOrigin = (rawUrl, appOrigin) => {
  const parsed = parseUrl(rawUrl);
  return parsed !== null && !hasCredentials(parsed) && originKey(parsed) === appOrigin;
};

/**
 * Decision for will-navigate and will-redirect: the main window may only move within the app's own origin.
 *
 * @param {string} rawUrl
 * @param {string} appOrigin value returned by appOriginOf
 * @returns {boolean}
 */
const isNavigationAllowed = (rawUrl, appOrigin) => hasAppOrigin(rawUrl, appOrigin);

/**
 * Scheme of a URL for log lines, so blocked URLs (which may carry tokens) are not written to the log.
 *
 * @param {string} rawUrl
 * @returns {string}
 */
const schemeForLog = rawUrl => parseUrl(rawUrl)?.protocol ?? "invalid-url";

module.exports = { appOriginOf, decideWindowOpen, hasAppOrigin, isNavigationAllowed, schemeForLog };
