// The identities the desktop app is installed and registered under: the stable app and the nightly
// test build, which installs next to it with its own data folder instead of over it.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/appIdentity.test.ts). electron-builder cannot read this file for the stable build,
// so the test keeps appId and appx.identityName in electron-builder.yml and electron-builder.dev.yml
// in step with STABLE. electron-builder.nightly.js builds its settings from NIGHTLY.

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   packageName: string,
 *   linkSchemes: readonly string[],
 *   updateChannel: string | null,
 * }} AppIdentity
 */

/**
 * The installed app.
 *
 * - id: electron-builder writes it into the macOS bundle identifier, the Windows installer's
 *   identity and the shortcuts' AppUserModelID; the main process sets the same id as its own
 *   AppUserModelID on Windows, so the running app belongs to the installed shortcuts.
 * - name: the productName. Electron names the data folder after it, the encrypted wallet included.
 * - packageName: the package.json name. electron-builder derives the Linux package and executable,
 *   the Windows install folder and the updater's download folder from it.
 * - linkSchemes: the schemes the app registers itself for. Social sign-in returns through umami://
 *   (see the scheme comment in electron.js).
 * - updateChannel: null follows only releases that are not prereleases.
 *
 * @type {Readonly<AppIdentity>}
 */
const STABLE = Object.freeze({
  id: "wtf.maroni.desktop",
  name: "Maroni",
  packageName: "@maroni/desktop",
  linkSchemes: Object.freeze(["maroni", "umami"]),
  updateChannel: null,
});

/**
 * A nightly test build. Every field that decides where the app is installed, where it keeps its
 * data and which links it receives differs from STABLE, so a nightly never opens a stable wallet.
 * It registers no link schemes: the social sign-in page returns only to umami://, which belongs to
 * an installed stable build.
 *
 * @type {Readonly<AppIdentity>}
 */
const NIGHTLY = Object.freeze({
  id: "wtf.maroni.desktop.nightly",
  name: "Maroni Nightly",
  packageName: "maroni-nightly",
  linkSchemes: Object.freeze([]),
  updateChannel: "nightly",
});

/**
 * The identity of a build with the given productName. electron-builder.nightly.js gives a nightly
 * its productName; every other build is the stable app.
 *
 * @param {unknown} productName
 * @returns {Readonly<AppIdentity>}
 */
const identityOf = productName => (productName === NIGHTLY.name ? NIGHTLY : STABLE);

// electron-builder writes the build's productName into the package.json at the root of the app
// archive, one folder above this file (build/ in the archive, public/ in the source tree).
const IDENTITY = identityOf(require("../package.json").productName);

/** The application id of the running build. */
const APP_ID = IDENTITY.id;

module.exports = { APP_ID, IDENTITY, NIGHTLY, STABLE, identityOf };
