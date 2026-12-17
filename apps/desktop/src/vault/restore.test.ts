import { DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY, type SealedDesktopWallet } from "@maroni/state";

import { restorePlainBackup, restoreSealedWallet } from "./restore";
import { type VaultStorage } from "./vault";

const vaultMock = () => ({
  pause: vi.fn(),
  flush: vi.fn(() => Promise.resolve()),
  resume: vi.fn(),
  lock: vi.fn(() => Promise.resolve()),
});

// A storage over a map whose writes of one key fail.
const storageFailingOn = (entries: Map<string, string>, failing?: string): VaultStorage => ({
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    if (key === failing) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    entries.set(key, value);
  },
  removeItem: key => {
    entries.delete(key);
  },
});

const sealed: SealedDesktopWallet = {
  [DESKTOP_ACCOUNTS_KEY]: "the sealed accounts of the file",
  [DESKTOP_ROOT_KEY]: "the sealed settings of the file",
};

describe("restoring an encrypted backup file", () => {
  it("frees replacement settings before putting larger accounts back after a failed reload", async () => {
    const before = new Map([
      [DESKTOP_ACCOUNTS_KEY, "large original accounts"],
      [DESKTOP_ROOT_KEY, "old"],
    ]);
    const entries = new Map(before);
    const storage = storageFailingOn(entries);
    const vault = vaultMock();
    vault.lock.mockRejectedValueOnce(new Error("Cannot reload"));
    const quota = 30;
    vi.spyOn(storage, "setItem").mockImplementation((key, value) => {
      const next = new Map(entries).set(key, value);
      if ([...next.values()].join("").length > quota) {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      }
      entries.set(key, value);
    });

    await expect(
      restoreSealedWallet(
        { [DESKTOP_ACCOUNTS_KEY]: "new", [DESKTOP_ROOT_KEY]: "large replacement settings" },
        vault,
        storage
      )
    ).rejects.toThrow("Cannot reload");
    expect(entries).toEqual(before);
    expect(vault.resume).toHaveBeenCalledTimes(1);
  });

  it("resumes and reports the original error even when rollback cannot remove a record", async () => {
    const entries = new Map([[DESKTOP_ACCOUNTS_KEY, "original"]]);
    const storage = storageFailingOn(entries, DESKTOP_ROOT_KEY);
    const vault = vaultMock();
    vi.spyOn(storage, "removeItem").mockImplementationOnce(() => {
      throw new Error("Cannot remove record");
    });

    await expect(restoreSealedWallet(sealed, vault, storage)).rejects.toThrow(
      "The quota has been exceeded."
    );
    expect(vault.resume).toHaveBeenCalledTimes(1);
    expect(entries.get(DESKTOP_ACCOUNTS_KEY)).toBe("original");
  });

  it("writes the sealed records over the stored ones, keeps copies set aside, and locks", async () => {
    const entries = new Map([
      [DESKTOP_ACCOUNTS_KEY, "the empty wallet's accounts"],
      [`${DESKTOP_ROOT_KEY}:unreadable`, "a copy kept"],
    ]);
    const vault = vaultMock();

    await restoreSealedWallet(sealed, vault, storageFailingOn(entries));

    expect(vault.pause).toHaveBeenCalledBefore(vault.lock);
    expect(vault.lock).toHaveBeenCalledWith("restored");
    expect(entries).toEqual(
      new Map([
        [DESKTOP_ACCOUNTS_KEY, "the sealed accounts of the file"],
        [`${DESKTOP_ROOT_KEY}:unreadable`, "a copy kept"],
        [DESKTOP_ROOT_KEY, "the sealed settings of the file"],
      ])
    );
  });

  it("puts the stored wallet back, and writes again, when the file's records do not fit", async () => {
    const before = new Map([
      [DESKTOP_ACCOUNTS_KEY, "the stored accounts"],
      [DESKTOP_ROOT_KEY, "the stored settings"],
    ]);
    const entries = new Map(before);
    const vault = vaultMock();

    await expect(
      restoreSealedWallet(sealed, vault, storageFailingOn(entries, DESKTOP_ROOT_KEY))
    ).rejects.toThrow("The quota has been exceeded.");

    // The failing write is the root's; the accounts were written and taken back.
    expect(entries.get(DESKTOP_ACCOUNTS_KEY)).toBe("the stored accounts");
    expect(entries).toEqual(before);
    expect(vault.resume).toHaveBeenCalledTimes(1);
    expect(vault.lock).not.toHaveBeenCalled();
  });
});

describe("restoring a plain backup file", () => {
  it("takes the stored wallet's records out, writes the file's plain records, and reloads", async () => {
    const entries = new Map([
      [DESKTOP_ACCOUNTS_KEY, "the empty wallet's accounts"],
      [DESKTOP_ROOT_KEY, "the empty wallet's settings"],
      [`${DESKTOP_ACCOUNTS_KEY}:unreadable`, "a copy kept"],
    ]);
    const vault = vaultMock();
    const reload = vi.fn();

    await restorePlainBackup(
      { "persist:accounts": "the file's accounts", "persist:root": null },
      vault,
      storageFailingOn(entries),
      reload
    );

    expect(reload).toHaveBeenCalledTimes(1);
    expect(vault.pause).toHaveBeenCalledBefore(reload);
    expect(entries.get(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe("a copy kept");
    expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(false);
    expect(entries.has(DESKTOP_ROOT_KEY)).toBe(false);
    expect(localStorage.getItem("persist:accounts")).toBe("the file's accounts");
  });

  it("puts the stored wallet's records back when the plain records cannot be written", async () => {
    const entries = new Map([[DESKTOP_ACCOUNTS_KEY, "the empty wallet's accounts"]]);
    const vault = vaultMock();
    const reload = vi.fn(() => {
      throw new Error("The page could not reload.");
    });

    await expect(
      restorePlainBackup(
        { "persist:accounts": "the file's accounts" },
        vault,
        storageFailingOn(entries),
        reload
      )
    ).rejects.toThrow("The page could not reload.");

    expect(entries.get(DESKTOP_ACCOUNTS_KEY)).toBe("the empty wallet's accounts");
    expect(localStorage.getItem("persist:accounts")).toBeNull();
    expect(vault.resume).toHaveBeenCalledTimes(1);
  });
});
