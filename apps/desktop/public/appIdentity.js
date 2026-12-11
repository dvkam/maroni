// The identity the desktop app is installed and registered under.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/appIdentity.test.ts). electron-builder cannot read this file, so the test keeps
// appId and appx.identityName in electron-builder.yml and electron-builder.dev.yml in step with it.

/**
 * The application id. electron-builder writes it into the macOS bundle identifier, the Windows
 * installer's identity and the shortcuts' AppUserModelID; the main process sets the same id as its
 * own AppUserModelID on Windows, so the running app belongs to the installed shortcuts.
 */
const APP_ID = "wtf.maroni.desktop";

module.exports = { APP_ID };
