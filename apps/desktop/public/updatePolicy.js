// Update consent policy for the Electron main process.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/updatePolicy.test.ts). electron.js applies the settings to electron-updater's
// autoUpdater and routes its events and the renderer's IPC messages through reduceUpdateEvent.

/**
 * Updates are still checked for and downloaded in the background, but nothing is installed until
 * the user clicks "Update Maroni" in the side bar. electron-updater's default (autoInstallOnAppQuit: true)
 * installs a downloaded update whenever the app quits, without asking.
 */
const UPDATER_SETTINGS = Object.freeze({
  autoDownload: true,
  autoInstallOnAppQuit: false,
});

/** @typedef {{ downloadedVersion: string | null }} UpdateState */
/**
 * @typedef {{ type: "downloaded", version?: string }
 *   | { type: "renderer-listening" }
 *   | { type: "install-requested" }} UpdateEvent
 */
/** @typedef {"notify-renderer" | "quit-and-install" | "none"} UpdateAction */

/** @returns {UpdateState} */
const initialUpdateState = () => ({ downloadedVersion: null });

/**
 * @param {UpdateState} state
 * @param {UpdateEvent} event
 * @returns {{ state: UpdateState, action: UpdateAction }}
 */
const reduceUpdateEvent = (state, event) => {
  switch (event?.type) {
    case "downloaded":
      return {
        state: { downloadedVersion: event.version ?? "unknown" },
        action: "notify-renderer",
      };
    case "renderer-listening":
      // The download can finish before the side bar (and its listener) exists, so tell it again.
      return { state, action: state.downloadedVersion === null ? "none" : "notify-renderer" };
    case "install-requested":
      // Only the user's click on "Update Maroni" gets here; install only what was actually downloaded.
      return { state, action: state.downloadedVersion === null ? "none" : "quit-and-install" };
    default:
      return { state, action: "none" };
  }
};

module.exports = { UPDATER_SETTINGS, initialUpdateState, reduceUpdateEvent };
