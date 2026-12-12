import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path, { join } from "node:path";

import type * as LocalDataModule from "../../public/localData.js";

// localData.js is a CommonJS file shipped next to electron.js, so it is loaded through Node's own
// require, exactly as the Electron main process does.
const { LOG_FILE_NAME, START_REMOVAL, WIPE_REMOVAL, removeLeftoverCopies, wipeLocalData } =
  createRequire(import.meta.url)("../../public/localData.js") as typeof LocalDataModule;

let userData: string;

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), "maroni-local-data-"));
});

afterEach(() => {
  rmSync(userData, { recursive: true, force: true });
});

// A data folder as a build with the removed storage migration left it, with the page's own
// storage database and the main process's log next to the copies.
const fillDataFolder = () => {
  const localStorageDir = join(userData, "Local Storage");
  mkdirSync(join(localStorageDir, "leveldb"), { recursive: true });
  writeFileSync(join(localStorageDir, "leveldb", "000003.log"), "the page's storage");
  mkdirSync(join(localStorageDir, "leveldb_backup"), { recursive: true });
  writeFileSync(join(localStorageDir, "leveldb_backup", "000003.log"), "a copy of it");
  writeFileSync(join(localStorageDir, "backup_leveldb.json"), '{"persist:accounts":{}}');
  writeFileSync(join(userData, LOG_FILE_NAME), "a log line\n");
  writeFileSync(join(userData, "maroni-desktop.old.log"), "an older log line\n");
};

const files = () => ({ fs: { rmSync, promises: { rm } }, path, userData });

// The error Node throws for a file another program holds, path included.
const busy = (code: string, target: string) =>
  Object.assign(new Error(`${code}: resource busy or locked, rm '${target}'`), { code });

type RmOptions = { recursive: boolean; force: boolean; maxRetries?: number; retryDelay?: number };

// An fs whose removals fail for the names given, after Node's own retries; it removes the rest.
const failingFs = (failing: Record<string, string>) => ({
  rmSync: vi.fn((target: string, options: RmOptions) => {
    const code = failing[path.basename(target)];
    if (code !== undefined) {
      throw busy(code, target);
    }
    rmSync(target, options);
  }),
  promises: {
    rm: vi.fn(async (target: string, options: RmOptions) => {
      const code = failing[path.basename(target)];
      if (code !== undefined) {
        throw busy(code, target);
      }
      return rm(target, options);
    }),
  },
});

const sessionMock = () => ({
  clearStorageData: vi.fn(() => Promise.resolve()),
  clearCache: vi.fn(() => Promise.resolve()),
});

// Node waits retryDelay milliseconds longer before each retry (1×, 2×, …).
const worstWaitMs = ({ maxRetries = 0, retryDelay = 100 }: RmOptions) =>
  (retryDelay * maxRetries * (maxRetries + 1)) / 2;

describe("removeLeftoverCopies", () => {
  it("removes both copies and nothing else", () => {
    fillDataFolder();

    expect(removeLeftoverCopies(files())).toEqual([]);

    expect(readdirSync(join(userData, "Local Storage"))).toEqual(["leveldb"]);
    expect(existsSync(join(userData, "Local Storage", "leveldb", "000003.log"))).toBe(true);
    expect(existsSync(join(userData, LOG_FILE_NAME))).toBe(true);
  });

  it("reports nothing when there is nothing to remove", () => {
    expect(removeLeftoverCopies(files())).toEqual([]);

    mkdirSync(join(userData, "Local Storage"));
    expect(removeLeftoverCopies(files())).toEqual([]);
  });

  it("removes the one copy that exists", () => {
    mkdirSync(join(userData, "Local Storage"));
    writeFileSync(join(userData, "Local Storage", "backup_leveldb.json"), "{}");

    expect(removeLeftoverCopies(files())).toEqual([]);
    expect(readdirSync(join(userData, "Local Storage"))).toEqual([]);
  });

  it("tries each copy once, so a held file never holds up the window", () => {
    fillDataFolder();
    const fs = failingFs({});

    removeLeftoverCopies({ ...files(), fs });

    expect(START_REMOVAL).toEqual({ recursive: true, force: true, maxRetries: 0 });
    expect(fs.rmSync.mock.calls.map(([, options]) => options)).toEqual([
      START_REMOVAL,
      START_REMOVAL,
    ]);
    expect(fs.promises.rm).not.toHaveBeenCalled();
  });

  it("goes on after a failure and reports it by name and code, without a path", () => {
    fillDataFolder();
    const fs = failingFs({ leveldb_backup: "EBUSY" });

    const failures = removeLeftoverCopies({ ...files(), fs });

    expect(failures).toEqual([{ item: "Local Storage/leveldb_backup", code: "EBUSY" }]);
    expect(JSON.stringify(failures)).not.toContain(userData);
    expect(fs.rmSync).toHaveBeenCalledTimes(2);
    expect(existsSync(join(userData, "Local Storage", "backup_leveldb.json"))).toBe(false);
  });

  it("never throws, whatever the file system throws", () => {
    const fs = {
      rmSync: () => {
        throw new TypeError("rmSync is not available");
      },
    };

    expect(removeLeftoverCopies({ ...files(), fs })).toEqual([
      { item: "Local Storage/leveldb_backup", code: "TypeError" },
      { item: "Local Storage/backup_leveldb.json", code: "TypeError" },
    ]);
  });
});

describe("wipeLocalData", () => {
  it("clears every kind of storage of the session and its cache, then removes the copies and the logs", async () => {
    fillDataFolder();
    const session = sessionMock();

    await expect(wipeLocalData({ session, ...files() })).resolves.toEqual([]);

    // Every storage type and origin: Electron's default when no options are given.
    expect(session.clearStorageData.mock.calls).toEqual([[]]);
    expect(session.clearCache).toHaveBeenCalledTimes(1);
    expect(session.clearStorageData.mock.invocationCallOrder[0]).toBeLessThan(
      session.clearCache.mock.invocationCallOrder[0]!
    );
    expect(readdirSync(userData)).toEqual(["Local Storage"]);
    // The page's own storage database is the session's to clear, not a file to delete.
    expect(readdirSync(join(userData, "Local Storage"))).toEqual(["leveldb"]);
  });

  it("reports nothing to remove as no failure", async () => {
    await expect(wipeLocalData({ session: sessionMock(), ...files() })).resolves.toEqual([]);
  });

  it("retries a file held for a moment, waiting at most about half a second for it", async () => {
    fillDataFolder();
    const fs = failingFs({});

    await wipeLocalData({ session: sessionMock(), ...files(), fs });

    expect(WIPE_REMOVAL).toEqual({ recursive: true, force: true, maxRetries: 2, retryDelay: 150 });
    expect(fs.promises.rm.mock.calls.map(([, options]) => options)).toEqual(
      Array(4).fill(WIPE_REMOVAL)
    );
    // Without blocking the main process: the synchronous removal is not used here.
    expect(fs.rmSync).not.toHaveBeenCalled();
    // 150 ms + 300 ms for one held entry; 1.8 s if all four entries were held.
    expect(worstWaitMs(WIPE_REMOVAL)).toBe(450);
    expect(4 * worstWaitMs(WIPE_REMOVAL)).toBeLessThanOrEqual(2000);
  });

  it("goes on after each failure and reports every one", async () => {
    fillDataFolder();
    const session = sessionMock();
    session.clearStorageData.mockRejectedValue(new Error("storage failed"));
    session.clearCache.mockRejectedValue(Object.assign(new Error("cache failed"), { code: "EIO" }));
    const fs = failingFs({ "backup_leveldb.json": "EPERM", [LOG_FILE_NAME]: "EBUSY" });

    const failures = await wipeLocalData({ session, ...files(), fs });

    expect(failures).toEqual([
      { item: "session storage", code: "Error" },
      { item: "HTTP cache", code: "EIO" },
      { item: "Local Storage/backup_leveldb.json", code: "EPERM" },
      { item: LOG_FILE_NAME, code: "EBUSY" },
    ]);
    expect(JSON.stringify(failures)).not.toContain(userData);
    expect(existsSync(join(userData, "Local Storage", "leveldb_backup"))).toBe(false);
    expect(existsSync(join(userData, "maroni-desktop.old.log"))).toBe(false);
  });
});
