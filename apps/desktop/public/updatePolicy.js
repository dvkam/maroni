// Update policy for the Electron main process.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/updatePolicy.test.ts). electron.js applies the settings to electron-updater's
// autoUpdater, asks decideOfferedUpdate what to do with each version the feed offers, and routes the
// updater's events and the renderer's IPC messages through reduceUpdateEvent.

/** @typedef {import("./appIdentity.js").AppIdentity} AppIdentity */

/**
 * Settings for electron-updater's autoUpdater in a build with the given identity.
 *
 * - Nothing is downloaded until decideOfferedUpdate allows it, and nothing is installed until the
 *   user clicks "Update Maroni" in the side bar. electron-updater's defaults (autoDownload and
 *   autoInstallOnAppQuit: true) download every version the feed offers and install it whenever the
 *   app quits, without asking.
 * - A stable build never looks at prereleases. electron-updater's default already follows the
 *   app's version, but the policy states it rather than relying on that.
 * - A nightly looks only at prereleases of its own channel. Setting a channel makes electron-updater
 *   allow downgrades, so allowDowngrade must be applied after channel.
 *
 * @param {Pick<AppIdentity, "updateChannel">} identity
 */
const updaterSettingsFor = identity =>
  Object.freeze({
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowPrerelease: identity.updateChannel !== null,
    allowDowngrade: false,
    channel: identity.updateChannel,
  });

/** @typedef {{ core: number[], prerelease: string[] }} Version */

const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

/**
 * @param {unknown} value
 * @returns {Version | null}
 */
const parseVersion = value => {
  const match = typeof value === "string" ? VERSION.exec(value) : null;
  if (!match) {
    return null;
  }
  return {
    core: [match[1], match[2], match[3]].map(Number),
    prerelease: match[4] === undefined ? [] : match[4].split("."),
  };
};

/** Semantic-versioning precedence of two prerelease identifiers. */
const compareIdentifiers = (/** @type {string} */ a, /** @type {string} */ b) => {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric) {
    return Math.sign(Number(a) - Number(b));
  }
  if (aNumeric !== bNumeric) {
    return aNumeric ? -1 : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Semantic-versioning precedence of two versions: negative, zero or positive. */
const compareVersions = (/** @type {Version} */ a, /** @type {Version} */ b) => {
  for (let index = 0; index < 3; index++) {
    if (a.core[index] !== b.core[index]) {
      return Math.sign(a.core[index] - b.core[index]);
    }
  }
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    // A release ranks above its prereleases.
    return Math.sign(b.prerelease.length - a.prerelease.length);
  }
  for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index++) {
    if (a.prerelease[index] === undefined) {
      return -1;
    }
    if (b.prerelease[index] === undefined) {
      return 1;
    }
    const difference = compareIdentifiers(a.prerelease[index], b.prerelease[index]);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
};

/**
 * Whether electron-updater checks that an update comes from the app's publisher before it runs it.
 *
 * - win32: NsisUpdater checks the installer's signature against the publisherName that
 *   electron-builder records in app-update.yml for a signed build, and runs any installer when
 *   there is none.
 * - darwin: Squirrel.Mac only installs an update that satisfies the running app's own code
 *   signature, and an unsigned app cannot update at all. An ad-hoc signature, which electron-builder
 *   leaves on an unsigned Apple Silicon build, names one exact build, so no other build satisfies it.
 *   Only an app signed with a certificate Apple issued can be updated.
 * - Linux (deb, rpm and AppImage): the download is only compared with the checksum listed in the
 *   same release; a deb or rpm package is then installed as root. Nothing checks who published it.
 *
 * @param {{ platform: string, publisherName?: unknown, signedByAppleCertificate?: boolean }} build
 * @returns {boolean}
 */
const canVerifyUpdates = ({ platform, publisherName, signedByAppleCertificate }) => {
  switch (platform) {
    case "win32":
      return Array.isArray(publisherName)
        ? publisherName.some(name => typeof name === "string" && name !== "")
        : typeof publisherName === "string" && publisherName !== "";
    case "darwin":
      return signedByAppleCertificate === true;
    default:
      return false;
  }
};

/** @typedef {"download" | "announce" | "ignore"} UpdateDecision */

/**
 * What to do with a version the update feed offers, whatever the feed returns:
 *
 * - "ignore" anything that is not newer than the running version, or not on the running build's
 *   channel. A stable build never takes a prerelease, and a nightly never takes a stable release
 *   or another prerelease channel.
 * - "download" (and later offer to install) a newer version only when the running build can verify
 *   the installer (see canVerifyUpdates).
 * - "announce" it otherwise: the user is told about it and can open its release page.
 *
 * @param {{
 *   updateChannel: string | null,
 *   currentVersion: string,
 *   offeredVersion: unknown,
 *   canVerify: boolean,
 * }} offer
 * @returns {UpdateDecision}
 */
const decideOfferedUpdate = ({ updateChannel, currentVersion, offeredVersion, canVerify }) => {
  const current = parseVersion(currentVersion);
  const offered = parseVersion(offeredVersion);
  if (current === null || offered === null) {
    return "ignore";
  }
  const offeredChannel = offered.prerelease.length === 0 ? null : offered.prerelease[0];
  if (offeredChannel !== updateChannel || compareVersions(offered, current) <= 0) {
    return "ignore";
  }
  return canVerify ? "download" : "announce";
};

const GITHUB_NAME = /^(?!\.+$)[A-Za-z0-9_.-]+$/;

/**
 * The GitHub release page of a version, in the repository app-update.yml names: the repository the
 * app updates from. Releases are tagged v<version>. Null when that is not a repository on github.com.
 *
 * @param {unknown} updateConfig app-update.yml as electron-updater reads it
 * @param {unknown} version
 * @returns {string | null}
 */
const releasePageUrl = (updateConfig, version) => {
  if (typeof updateConfig !== "object" || updateConfig === null) {
    return null;
  }
  const { provider, host, owner, repo } = /** @type {Record<string, unknown>} */ (updateConfig);
  if (
    provider !== "github" ||
    (host != null && host !== "github.com") ||
    typeof owner !== "string" ||
    typeof repo !== "string" ||
    !GITHUB_NAME.test(owner) ||
    !GITHUB_NAME.test(repo) ||
    typeof version !== "string" ||
    parseVersion(version) === null
  ) {
    return null;
  }
  return `https://github.com/${owner}/${repo}/releases/tag/v${encodeURIComponent(version)}`;
};

/** @typedef {{ version: string, releasePage: string }} AnnouncedUpdate */
/** @typedef {{ downloadedVersion: string | null, announcedUpdate: AnnouncedUpdate | null }} UpdateState */
/**
 * @typedef {{ type: "downloaded", version?: string }
 *   | { type: "announced", version: string, releasePage: string }
 *   | { type: "renderer-listening" }
 *   | { type: "install-requested" }} UpdateEvent
 */
/** @typedef {"notify-renderer" | "announce-to-renderer" | "quit-and-install" | "none"} UpdateAction */

/** @returns {UpdateState} */
const initialUpdateState = () => ({ downloadedVersion: null, announcedUpdate: null });

/**
 * @param {UpdateState} state
 * @param {UpdateEvent} event
 * @returns {{ state: UpdateState, action: UpdateAction }}
 */
const reduceUpdateEvent = (state, event) => {
  switch (event?.type) {
    case "downloaded":
      return {
        state: { ...state, downloadedVersion: event.version ?? "unknown" },
        action: "notify-renderer",
      };
    case "announced":
      return {
        state: {
          ...state,
          announcedUpdate: { version: event.version, releasePage: event.releasePage },
        },
        action: "announce-to-renderer",
      };
    case "renderer-listening":
      // The update can be found before the side bar (and its listener) exists, so tell it again.
      if (state.downloadedVersion !== null) {
        return { state, action: "notify-renderer" };
      }
      return { state, action: state.announcedUpdate === null ? "none" : "announce-to-renderer" };
    case "install-requested":
      // Only the user's click on "Update Maroni" gets here; install only what was actually downloaded.
      return { state, action: state.downloadedVersion === null ? "none" : "quit-and-install" };
    default:
      return { state, action: "none" };
  }
};

module.exports = {
  canVerifyUpdates,
  decideOfferedUpdate,
  initialUpdateState,
  reduceUpdateEvent,
  releasePageUrl,
  updaterSettingsFor,
};
