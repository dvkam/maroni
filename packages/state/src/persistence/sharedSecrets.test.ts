import { readFileSync } from "node:fs";
import path from "node:path";

import { mockMnemonicAccount } from "@maroni/core";
import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { mnemonic1, mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";
import { type Mock } from "vitest";

import { type KeyValueStorage, type StorePersistor } from "./persistor";
import { PASSWORD_CHANGE_KEY, describeSecretsChange, watchStoredSecrets } from "./sharedSecrets";
import { WEB_ACCOUNTS_KEY, WEB_ROOT_KEY } from "./webLayout";
import { type Backup, reloadWithBackup } from "../hooks/backup";
import { useGetSecretKey } from "../hooks/getAccountData";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { type MaroniStore, initializePersistence, makeStore } from "../store";
import { renderHook } from "../testUtils";
import { changeMnemonicPassword } from "../thunks/changeMnemonicPassword";
import { PASSKEY_UNLOCK_KEY } from "../utils/passkeyUnlockStorage";
import { readPasswordAttempts } from "../utils/passwordAttempts";

// Two tabs of one browser: two stores, each with its own persistor, over one storage. In a
// browser every tab runs this code in a page of its own; here they share one, so `actIn` makes
// the tab that acts the one this page watches.

const OLD_PASSWORD = "the old password";
const NEW_PASSWORD = "the new password";
const NONCE = "ab".repeat(32);
const FINGERPRINT = "fixture-seed";
const FIRST = mockMnemonicAccount(0, { seedFingerPrint: FINGERPRINT });
const SECOND = mockMnemonicAccount(1, { seedFingerPrint: FINGERPRINT });
const OUT_OF_DATE = "The wallet was changed in another tab. Unlock again to continue.";
const CONTACT = { name: "Bob", pkh: SECOND.address.pkh, network: "mainnet" };

// Ciphertexts for the tests that only move them around; they are never decrypted.
const fakeSecret = (data: string): EncryptedData => ({ iv: "iv", salt: "salt", data });

type Storage = KeyValueStorage & {
  /** Runs before every read of the accounts record. */
  beforeAccountsRead: (() => void) | null;
  /**
   * What this tab's process reads for the accounts record while its copy has not caught up
   * with another process's write; null when it has.
   */
  staleAccounts: string | null;
  failWrites: boolean;
};

// Synchronous, as localStorage is.
const makeStorage = (entries: Map<string, string>): Storage => {
  const storage: Storage = {
    synchronous: true,
    beforeAccountsRead: null,
    staleAccounts: null,
    failWrites: false,
    getItem: key => {
      if (key !== WEB_ACCOUNTS_KEY) {
        return entries.get(key) ?? null;
      }
      storage.beforeAccountsRead?.();
      return storage.staleAccounts ?? entries.get(key) ?? null;
    },
    setItem: (key, value) => {
      if (storage.failWrites) {
        throw new Error("The quota has been exceeded.");
      }
      entries.set(key, value);
    },
    removeItem: key => {
      entries.delete(key);
    },
  };
  return storage;
};

type Tab = {
  readonly store: MaroniStore;
  readonly persistor: StorePersistor;
  readonly storage: Storage;
  /** What the tab is told once another tab has replaced its secrets. */
  readonly locked: Mock<(lostChanges: boolean) => void>;
};

const opened: Tab[] = [];
let stopWatching: (() => void) | undefined;

const tabOver = (storage: Storage): Tab => {
  const store = makeStore();
  const { persistor } = initializePersistence(store, NONCE, storage);
  const tab: Tab = { store, persistor, storage, locked: vi.fn<(lostChanges: boolean) => void>() };
  opened.push(tab);
  return tab;
};

const openTab = async (entries: Map<string, string>): Promise<Tab> => {
  const tab = tabOver(makeStorage(entries));
  await vi.waitFor(() => expect(tab.persistor.getState().bootstrapped).toBe(true));
  // The write every start makes, so that it does not land in the middle of a test.
  await tab.persistor.flush();
  return tab;
};

const actIn = (tab: Tab) => {
  stopWatching?.();
  stopWatching = watchStoredSecrets(tab.persistor, tab.locked);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// The stored text of the seed phrases, as the lock screen reads it.
const storedSeedPhrases = (entries: Map<string, string>): unknown => {
  const record: unknown = JSON.parse(entries.get(WEB_ACCOUNTS_KEY) ?? "{}");
  return isRecord(record) ? record["seedPhrases"] : undefined;
};

const storedSeed = (entries: Map<string, string>): EncryptedData => {
  const text = storedSeedPhrases(entries);
  const seedPhrases: unknown = typeof text === "string" ? JSON.parse(text) : null;
  const seed = isRecord(seedPhrases) ? seedPhrases[FINGERPRINT] : undefined;
  if (!isRecord(seed) || typeof seed["data"] !== "string") {
    throw new Error("No stored seed phrase");
  }
  return { iv: String(seed["iv"]), salt: String(seed["salt"]), data: seed["data"] };
};

const storedSeedFingerprints = (entries: Map<string, string>) => {
  const text = storedSeedPhrases(entries);
  const seedPhrases: unknown = typeof text === "string" ? JSON.parse(text) : null;
  return isRecord(seedPhrases) ? Object.keys(seedPhrases) : [];
};

const heldSeedPhrases = (tab: Tab) => JSON.stringify(tab.store.getState().accounts.seedPhrases);

// What a tab that has to lock says, as the web app works it out.
const reasonIn = (entries: Map<string, string>) =>
  describeSecretsChange(
    entries.get(WEB_ACCOUNTS_KEY) ?? null,
    localStorage.getItem(PASSWORD_CHANGE_KEY)
  );

const opens = async (encrypted: EncryptedData, password: string) =>
  decrypt(encrypted, password).then(
    () => true,
    () => false
  );

let oldSeed: EncryptedData;

beforeAll(async () => {
  oldSeed = await encrypt(mnemonic1, OLD_PASSWORD);
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  stopWatching?.();
  stopWatching = undefined;
  opened.splice(0).forEach(tab => tab.persistor.pause());
  vi.restoreAllMocks();
});

// Tab B sets up the wallet; tab A opens it afterwards, as a second tab would.
const openWalletInTwoTabs = async (seed: EncryptedData = oldSeed) => {
  const entries = new Map<string, string>();
  const b = await openTab(entries);
  b.store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: FINGERPRINT,
      accounts: [FIRST, SECOND],
      encryptedMnemonic: seed,
    })
  );
  b.store.dispatch(accountsActions.setCurrent(FIRST.address.pkh));
  b.store.dispatch(accountsActions.setDefaultAccount());
  await b.persistor.flush();
  const a = await openTab(entries);
  return { entries, a, b };
};

const changePasswordIn = async (tab: Tab) => {
  actIn(tab);
  await tab.store.dispatch(
    changeMnemonicPassword({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
  );
};

describe("a password change in one tab", () => {
  it("locks the other tab as soon as the storage event arrives, saying the password changed", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));
    const { entries, a, b } = await openWalletInTwoTabs();

    await changePasswordIn(b);
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();

    actIn(a);
    expect(a.locked).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent("storage", { key: WEB_ACCOUNTS_KEY }));

    await vi.waitFor(() => expect(a.locked).toHaveBeenCalledTimes(1));
    // Tab A had nothing unwritten.
    expect(a.locked).toHaveBeenCalledWith(false);
    expect(b.persistor.getState().superseded).toBe(false);
    expect(reasonIn(entries)).toBe("passwordChanged");
  });

  it("is known as a password change from the moment its write lands", async () => {
    const { entries, b } = await openWalletInTwoTabs();
    const reasons: string[] = [];
    const write = b.storage.setItem;
    b.storage.setItem = (key, value) => {
      write(key, value);
      // What another tab that hears of this write right away would say.
      if (
        key === WEB_ACCOUNTS_KEY &&
        JSON.stringify(storedSeed(entries)) !== JSON.stringify(oldSeed)
      ) {
        reasons.push(reasonIn(entries));
      }
    };

    await changePasswordIn(b);

    expect(reasons).toEqual(["passwordChanged"]);
  });

  it.each([
    ["pageshow", () => window.dispatchEvent(new Event("pageshow"))],
    ["visibilitychange", () => document.dispatchEvent(new Event("visibilitychange"))],
  ])("locks the other tab on %s when the storage event never came", async (_name, fire) => {
    const { a, b } = await openWalletInTwoTabs();
    await changePasswordIn(b);

    actIn(a);
    fire();

    await vi.waitFor(() => expect(a.locked).toHaveBeenCalledTimes(1));
  });

  it("refuses the old and the new password in the other tab when no event came at all", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    const heldByA = a.store.getState().accounts.seedPhrases[FINGERPRINT]!;

    await changePasswordIn(b);

    // What tab A holds still opens with the old password: only the check keeps it from use.
    await expect(decrypt(heldByA, OLD_PASSWORD)).resolves.toBe(mnemonic1);
    actIn(a);
    const { result } = renderHook(() => useGetSecretKey(), { store: a.store });
    await expect(result.current(FIRST, OLD_PASSWORD)).rejects.toThrow(OUT_OF_DATE);
    await expect(result.current(FIRST, NEW_PASSWORD)).rejects.toThrow(OUT_OF_DATE);
    // Neither was tried, so neither counts as a wrong password.
    expect((await readPasswordAttempts(Date.now())).failedCount).toBe(0);
    expect(a.locked).toHaveBeenCalledTimes(1);

    // Unlocked again, a tab reads the new copy, which the new password opens.
    const next = await openTab(entries);
    actIn(next);
    const reopened = renderHook(() => useGetSecretKey(), { store: next.store });
    await expect(reopened.result.current(FIRST, NEW_PASSWORD)).resolves.toMatch(/^edsk/);
  });

  it("is never undone by a later write of the other tab", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    await changePasswordIn(b);
    const afterChange = entries.get(WEB_ACCOUNTS_KEY);

    // The other tab knows nothing of the change and selects another account.
    a.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    await a.persistor.flush();

    expect(entries.get(WEB_ACCOUNTS_KEY)).toBe(afterChange);
    // The selection was this tab's own change, and it is not written.
    expect(a.persistor.getState()).toMatchObject({ superseded: true, lostChanges: true });
    a.store.dispatch(accountsActions.setCurrent(FIRST.address.pkh));
    await a.persistor.flush();
    expect(entries.get(WEB_ACCOUNTS_KEY)).toBe(afterChange);

    const next = await openTab(entries);
    expect(next.store.getState().accounts.seedPhrases).toEqual(
      b.store.getState().accounts.seedPhrases
    );
  });

  it("counts as stored when another change of the accounts comes during its write", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    // Any change of the accounts (a selection here) right before the write compares.
    let changed = false;
    b.storage.beforeAccountsRead = () => {
      if (!changed && b.store.getState().accounts.seedPhrases[FINGERPRINT] !== oldSeed) {
        changed = true;
        b.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
      }
    };

    await changePasswordIn(b);
    await b.persistor.flush();

    expect(changed).toBe(true);
    expect(storedSeedPhrases(entries)).toBe(heldSeedPhrases(b));
    expect(b.persistor.getState().superseded).toBe(false);
    expect(await a.persistor.checkStoredSecrets()).toBe("superseded");
    expect(reasonIn(entries)).toBe("passwordChanged");
  });

  it("that fails to be stored leaves every tab and the storage on the old password", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { entries, a, b } = await openWalletInTwoTabs();
    const before = storedSeedPhrases(entries);
    const { seedPhrases, secretKeys } = b.store.getState().accounts;
    b.storage.failWrites = true;

    await expect(changePasswordIn(b)).rejects.toThrow(
      "The new password could not be saved. Your password has not changed."
    );

    expect(b.store.getState().accounts.seedPhrases).toBe(seedPhrases);
    expect(b.store.getState().accounts.secretKeys).toBe(secretKeys);
    expect(storedSeedPhrases(entries)).toBe(before);
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    expect(localStorage.getItem(PASSWORD_CHANGE_KEY)).toBeNull();
    // Once storage works again, what tab B writes is the old copy, and tab A stays open.
    b.storage.failWrites = false;
    await b.persistor.flush();
    expect(storedSeedPhrases(entries)).toBe(JSON.stringify(seedPhrases));
    expect(await a.persistor.checkStoredSecrets()).toBe("saved");
    expect(a.persistor.getState().superseded).toBe(false);
  });

  it("survives a tab in another process writing the old secrets back from a stale copy", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    const beforeChange = entries.get(WEB_ACCOUNTS_KEY) ?? null;
    a.storage.staleAccounts = beforeChange;

    await changePasswordIn(b);
    // Tab A compares against its stale copy, which still matches, and writes the old secrets.
    a.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    await a.persistor.flush();
    expect(await opens(storedSeed(entries), OLD_PASSWORD)).toBe(true);

    // Tab B hears of that write and puts its own back.
    window.dispatchEvent(new StorageEvent("storage", { key: WEB_ACCOUNTS_KEY }));
    await vi.waitFor(() => expect(storedSeedPhrases(entries)).toBe(heldSeedPhrases(b)));
    expect(await opens(storedSeed(entries), NEW_PASSWORD)).toBe(true);
    expect(await opens(storedSeed(entries), OLD_PASSWORD)).toBe(false);
    expect(b.locked).not.toHaveBeenCalled();

    // Tab A's copy catches up; it stops writing and locks, told that the password changed.
    a.storage.staleAccounts = null;
    actIn(a);
    expect(await a.persistor.checkStoredSecrets()).toBe("superseded");
    await vi.waitFor(() => expect(a.locked).toHaveBeenCalledTimes(1));
    expect(reasonIn(entries)).toBe("passwordChanged");
  });
});

describe("the other tab", () => {
  it("keeps writing while another tab changes only what is not secret", async () => {
    const { entries, a, b } = await openWalletInTwoTabs(fakeSecret("seed"));

    b.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    await b.persistor.flush();
    a.store.dispatch(
      accountsActions.addSecretKey({ pkh: "tz1own", encryptedSecretKey: fakeSecret("key") })
    );
    await a.persistor.flush();

    expect(a.persistor.getState().superseded).toBe(false);
    const stored: unknown = JSON.parse(entries.get(WEB_ACCOUNTS_KEY) ?? "{}");
    expect(stored).toMatchObject({ secretKeys: JSON.stringify({ tz1own: fakeSecret("key") }) });
    expect(await a.persistor.checkStoredSecrets()).toBe("saved");
  });

  it("does not drop a seed phrase another tab added, and calls that a change of the wallet", async () => {
    const { entries, a, b } = await openWalletInTwoTabs(fakeSecret("seed"));
    b.store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: "added",
        accounts: [mockMnemonicAccount(5, { seedFingerPrint: "added" })],
        encryptedMnemonic: fakeSecret("added seed"),
      })
    );
    await b.persistor.flush();

    a.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    await a.persistor.flush();

    expect(storedSeedFingerprints(entries)).toEqual([FINGERPRINT, "added"]);
    expect(a.persistor.getState().superseded).toBe(true);
    expect(reasonIn(entries)).toBe("walletChanged");
  });

  it("that added a seed phrase while the password changed elsewhere is told to use the new one", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    await changePasswordIn(b);

    a.store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: "added",
        accounts: [mockMnemonicAccount(5, { seedFingerPrint: "added" })],
        encryptedMnemonic: fakeSecret("added seed"),
      })
    );
    await a.persistor.flush();

    expect(storedSeedFingerprints(entries)).toEqual([FINGERPRINT]);
    expect(a.persistor.getState()).toMatchObject({ superseded: true, lostChanges: true });
    expect(reasonIn(entries)).toBe("passwordChanged");
  });

  it("writes nothing back, the root record included, after the wallet was removed in another tab", async () => {
    const { entries, a, b } = await openWalletInTwoTabs(fakeSecret("seed"));
    await b.persistor.purge();
    expect(Array.from(entries.keys())).toEqual([]);

    a.store.dispatch(contactsActions.upsert(CONTACT));
    await a.persistor.flush();

    expect(Array.from(entries.keys())).toEqual([]);
    expect(a.persistor.getState().superseded).toBe(true);
  });

  it("does not lock when two tabs move a legacy profile to the current layout at once", async () => {
    const fixture: unknown = JSON.parse(
      readFileSync(path.join(import.meta.dirname, "legacyWebBackup.fixture.json"), "utf8")
    );
    if (
      !isRecord(fixture) ||
      typeof fixture["nonce"] !== "string" ||
      !isRecord(fixture["backup"]) ||
      typeof fixture["backup"]["persist:accounts"] !== "string" ||
      typeof fixture["backup"]["persist:root"] !== "string"
    ) {
      throw new Error("The legacy web backup fixture is not in the expected shape.");
    }
    const entries = new Map([
      ["persist:accounts", fixture["backup"]["persist:accounts"]],
      ["persist:root", fixture["backup"]["persist:root"]],
    ]);
    const nonce = fixture["nonce"];
    const tabs = [0, 1].map(() => {
      const store = makeStore();
      const { persistor } = initializePersistence(store, nonce, makeStorage(entries));
      opened.push({
        store,
        persistor,
        storage: makeStorage(entries),
        locked: vi.fn<(lostChanges: boolean) => void>(),
      });
      return persistor;
    });
    await vi.waitFor(() => {
      expect(tabs.every(persistor => persistor.getState().bootstrapped)).toBe(true);
    });
    await Promise.all(tabs.map(async persistor => persistor.flush()));

    expect(tabs.map(persistor => persistor.getState().superseded)).toEqual([false, false]);
    expect(entries.has(WEB_ACCOUNTS_KEY)).toBe(true);
    expect(entries.has(WEB_ROOT_KEY)).toBe(true);
  });
});

// A watched tab over localStorage, where a restore and a sign-out write.
const openInLocalStorage = async () => {
  const store = makeStore();
  const { persistor } = initializePersistence(store, NONCE);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  store.dispatch(accountsActions.addAccount(FIRST));
  store.dispatch(
    accountsActions.addSecretKey({ pkh: "tz1own", encryptedSecretKey: fakeSecret("key") })
  );
  await persistor.flush();
  const tab: Tab = {
    store,
    persistor,
    storage: makeStorage(new Map()),
    locked: vi.fn<(lostChanges: boolean) => void>(),
  };
  opened.push(tab);
  actIn(tab);
  return tab;
};

// Every way a tab looks at the stored secrets again.
const lookAgain = () => {
  window.dispatchEvent(new Event("pageshow"));
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new StorageEvent("storage", { key: WEB_ACCOUNTS_KEY }));
};

const accountsRecordText = (seedPhrases: object, secretKeys: object) =>
  JSON.stringify({
    seedPhrases: JSON.stringify(seedPhrases),
    secretKeys: JSON.stringify(secretKeys),
  });

describe("this tab replacing the stored wallet itself", () => {
  beforeEach(() => {
    mockWindowLocation();
  });

  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("does not lock while restoring a backup, before the reload", async () => {
    const tab = await openInLocalStorage();
    const backup: Backup = {
      [WEB_ACCOUNTS_KEY]: accountsRecordText({ restored: fakeSecret("restored") }, {}),
    };
    const reload = vi.fn(lookAgain);

    await reloadWithBackup(backup, tab.persistor, reload);
    lookAgain();
    expect(await tab.persistor.checkStoredSecrets()).toBe("unsaved");

    expect(reload).toHaveBeenCalledTimes(1);
    expect(tab.persistor.getState().superseded).toBe(false);
    expect(tab.locked).not.toHaveBeenCalled();
  });

  it("does not lock while signing out", async () => {
    const tab = await openInLocalStorage();

    // What `logout` (../beacon/WalletClient.ts, a stand-in in these tests) does to storage.
    tab.persistor.pause();
    lookAgain();
    localStorage.clear();
    sessionStorage.clear();
    lookAgain();
    expect(await tab.persistor.checkStoredSecrets()).toBe("unsaved");

    expect(localStorage.getItem(WEB_ACCOUNTS_KEY)).toBeNull();
    expect(tab.persistor.getState().superseded).toBe(false);
    expect(tab.locked).not.toHaveBeenCalled();
  });
});

describe("describeSecretsChange", () => {
  const afterChange = accountsRecordText({ seed: fakeSecret("new") }, { tz1: fakeSecret("new") });

  it("calls it a password change only for the secrets a password change stored", () => {
    expect(describeSecretsChange(afterChange, afterChange)).toBe("passwordChanged");
    // Changed again since: an account added, or an older backup restored.
    expect(
      describeSecretsChange(accountsRecordText({ seed: fakeSecret("new") }, {}), afterChange)
    ).toBe("walletChanged");
    // No password change in this browser, as for a wallet without a password.
    expect(describeSecretsChange(accountsRecordText({}, {}), null)).toBe("walletChanged");
    expect(describeSecretsChange("not a record", afterChange)).toBe("walletChanged");
    expect(describeSecretsChange(null, afterChange)).toBe("walletChanged");
  });
});
