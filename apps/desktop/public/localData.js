// What the main process removes from the app's data folder (app.getPath("userData")): at every
// start, the copies of the page's storage that an old storage migration left there, and at
// off-boarding, everything the page cannot clear itself.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/localData.test.ts). electron.js passes in fs, path, the data folder and, at
// off-boarding, the window's session.

/** The main process's log file in the data folder (electron-log, configured in electron.js). */
const LOG_FILE_NAME = "maroni-desktop.log";

// electron-log moves a log that grew too big to <name>.old.log next to it.
const OLD_LOG_FILE_NAME = "maroni-desktop.old.log";

// What development and test builds left in the data folder: a storage migration, since removed,
// copied the whole storage database to leveldb_backup at every start, and wrote what it found of
// an older storage to backup_leveldb.json as plain JSON.
const LEFTOVER_COPIES = Object.freeze([
  Object.freeze(["Local Storage", "leveldb_backup"]),
  Object.freeze(["Local Storage", "backup_leveldb.json"]),
]);

const LOG_FILES = Object.freeze([
  Object.freeze([LOG_FILE_NAME]),
  Object.freeze([OLD_LOG_FILE_NAME]),
]);

/**
 * @typedef {{ item: string, code: string }} Failure what could not be removed, by its name in the
 *   data folder, and the error's code. Never a path: the data folder's path contains the name of
 *   the person's account on the computer.
 */

/**
 * @param {string} item
 * @param {unknown} error
 * @returns {Failure}
 */
const failureOf = (item, error) => {
  const { code, name } = /** @type {{ code?: unknown, name?: unknown }} */ (
    typeof error === "object" && error !== null ? error : {}
  );
  return {
    item,
    code: typeof code === "string" ? code : typeof name === "string" ? name : "unknown",
  };
};

// At start: one try each, so a locked file never holds up the window; the next start tries again.
const START_REMOVAL = Object.freeze({ recursive: true, force: true, maxRetries: 0 });

// At off-boarding, a file that an antivirus scanner or indexer holds for a moment (EBUSY, EPERM
// on Windows) gets two more tries. Node waits retryDelay longer before each retry: 150 ms, then
// 300 ms, so at most 450 ms for an entry, and 1.8 s if all four were held.
const WIPE_REMOVAL = Object.freeze({
  recursive: true,
  force: true,
  maxRetries: 2,
  retryDelay: 150,
});

/**
 * Removes each entry that exists, a folder with everything in it. A missing entry is not a failure.
 *
 * @param {{ fs: { rmSync: Function }, path: { join: Function }, userData: string }} deps
 * @param {readonly (readonly string[])[]} entries paths relative to the data folder
 * @returns {Failure[]}
 */
const removeEntriesNow = ({ fs, path, userData }, entries) =>
  entries.flatMap(segments => {
    const item = segments.join("/");
    try {
      fs.rmSync(path.join(userData, ...segments), START_REMOVAL);
      return [];
    } catch (error) {
      return [failureOf(item, error)];
    }
  });

/**
 * removeEntriesNow with retries, without blocking the main process while it waits.
 *
 * @param {{ fs: { promises: { rm: Function } }, path: { join: Function }, userData: string }} deps
 * @param {readonly (readonly string[])[]} entries paths relative to the data folder
 * @returns {Promise<Failure[]>}
 */
const removeEntriesWithRetries = async ({ fs, path, userData }, entries) => {
  /** @type {Failure[]} */
  const failures = [];
  for (const segments of entries) {
    try {
      await fs.promises.rm(path.join(userData, ...segments), WIPE_REMOVAL);
    } catch (error) {
      failures.push(failureOf(segments.join("/"), error));
    }
  }
  return failures;
};

/**
 * Removes the leftover copies of the page's storage (LEFTOVER_COPIES) if they exist. Never
 * throws, and never retries, so it never holds up the start.
 *
 * @param {{ fs: { rmSync: Function }, path: { join: Function }, userData: string }} deps
 * @returns {Failure[]}
 */
const removeLeftoverCopies = deps => removeEntriesNow(deps, LEFTOVER_COPIES);

/**
 * At off-boarding, after the page has cleared its own storage: clears every kind of storage of the
 * window's session (localStorage, IndexedDB, cookies, caches and the rest Electron's
 * clearStorageData covers) and its HTTP cache, then removes the leftover copies and the log files,
 * retrying a file that is held for a moment (WIPE_REMOVAL). Every step runs even when one before
 * it failed. Never throws.
 *
 * @param {{
 *   session: { clearStorageData: () => Promise<void>, clearCache: () => Promise<void> },
 *   fs: { promises: { rm: Function } },
 *   path: { join: Function },
 *   userData: string,
 * }} deps
 * @returns {Promise<Failure[]>} empty when everything was cleared
 */
const wipeLocalData = async ({ session, ...files }) => {
  /** @type {Failure[]} */
  const failures = [];
  try {
    await session.clearStorageData();
  } catch (error) {
    failures.push(failureOf("session storage", error));
  }
  try {
    await session.clearCache();
  } catch (error) {
    failures.push(failureOf("HTTP cache", error));
  }
  failures.push(...(await removeEntriesWithRetries(files, [...LEFTOVER_COPIES, ...LOG_FILES])));
  return failures;
};

module.exports = {
  LOG_FILE_NAME,
  START_REMOVAL,
  WIPE_REMOVAL,
  removeLeftoverCopies,
  wipeLocalData,
};
