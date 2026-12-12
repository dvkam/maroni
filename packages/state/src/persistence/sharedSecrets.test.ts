import { mockMnemonicAccount } from "@maroni/core";
import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { mnemonic1 } from "@maroni/test-utils";

import { type Mock } from "vitest";

import { type KeyValueStorage, type StorePersistor } from "./persistor";
import { describeSecretsChange, watchStoredSecrets } from "./sharedSecrets";
import { WEB_ACCOUNTS_KEY } from "./webLayout";
import { useGetSecretKey } from "../hooks/getAccountData";
import { accountsActions } from "../slices/accounts/accounts";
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

// Ciphertexts for the tests that only move them around; they are never decrypted.
const fakeSecret = (data: string): EncryptedData => ({ iv: "iv", salt: "salt", data });

type Storage = KeyValueStorage & {
  /** Holds every read until the returned function is called, like a tab that was frozen. */
  freeze: () => () => void;
  failWrites: boolean;
};

const makeStorage = (entries: Map<string, string>): Storage => {
  let frozen: Promise<void> | null = null;
  const storage: Storage = {
    failWrites: false,
    freeze: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      frozen = promise;
      return () => {
        frozen = null;
        resolve();
      };
    },
    getItem: async key => {
      await frozen;
      return entries.get(key) ?? null;
    },
    setItem: async (key, value) => {
      if (storage.failWrites) {
        throw new Error("The quota has been exceeded.");
      }
      entries.set(key, value);
      return Promise.resolve();
    },
    removeItem: async key => {
      entries.delete(key);
      return Promise.resolve();
    },
  };
  return storage;
};

type Tab = {
  readonly store: MaroniStore;
  readonly persistor: StorePersistor;
  readonly storage: Storage;
  /** What the tab is told once another tab has replaced its secrets. */
  readonly locked: Mock<() => void>;
};

const opened: Tab[] = [];
let stopWatching: (() => void) | undefined;

const openTab = async (entries: Map<string, string>): Promise<Tab> => {
  const store = makeStore();
  const storage = makeStorage(entries);
  const { persistor } = initializePersistence(store, NONCE, storage);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  const tab: Tab = { store, persistor, storage, locked: vi.fn<() => void>() };
  opened.push(tab);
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

const storedSeedFingerprints = (entries: Map<string, string>) => {
  const text = storedSeedPhrases(entries);
  const seedPhrases: unknown = typeof text === "string" ? JSON.parse(text) : null;
  return isRecord(seedPhrases) ? Object.keys(seedPhrases) : [];
};

const accountsRecord = (seedPhrases: object, secretKeys: object) =>
  JSON.stringify({
    seedPhrases: JSON.stringify(seedPhrases),
    secretKeys: JSON.stringify(secretKeys),
  });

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
  // The write every start makes, so that it does not land in the middle of a test.
  await a.persistor.flush();
  return { entries, a, b };
};

const changePasswordIn = async (tab: Tab) => {
  actIn(tab);
  await tab.store.dispatch(
    changeMnemonicPassword({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
  );
};

describe("a password change in one tab", () => {
  it("locks the other tab as soon as the storage event arrives, and turns off passkey unlock", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));
    const { a, b } = await openWalletInTwoTabs();

    await changePasswordIn(b);
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();

    actIn(a);
    expect(a.locked).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent("storage", { key: WEB_ACCOUNTS_KEY }));

    await vi.waitFor(() => expect(a.locked).toHaveBeenCalledTimes(1));
    expect(a.persistor.getState().superseded).toBe(true);
    expect(b.persistor.getState().superseded).toBe(false);
  });

  it("refuses the old and the new password in the other tab when the event never came", async () => {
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
    expect(a.persistor.getState().superseded).toBe(true);
    // Nothing it does later is written either.
    a.store.dispatch(accountsActions.setCurrent(FIRST.address.pkh));
    await a.persistor.flush();
    expect(entries.get(WEB_ACCOUNTS_KEY)).toBe(afterChange);

    const next = await openTab(entries);
    expect(next.store.getState().accounts.seedPhrases).toEqual(
      b.store.getState().accounts.seedPhrases
    );
  });

  it("is not undone by a tab that was frozen while writing", async () => {
    const { entries, a, b } = await openWalletInTwoTabs();
    a.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    const thaw = a.storage.freeze();
    const writing = a.persistor.flush();

    await changePasswordIn(b);
    const afterChange = entries.get(WEB_ACCOUNTS_KEY);
    thaw();
    await writing;

    expect(entries.get(WEB_ACCOUNTS_KEY)).toBe(afterChange);
    expect(a.persistor.getState().superseded).toBe(true);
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
    // Once storage works again, what tab B writes is the old copy, and tab A stays open.
    b.storage.failWrites = false;
    await b.persistor.flush();
    expect(storedSeedPhrases(entries)).toBe(JSON.stringify(seedPhrases));
    expect(await a.persistor.checkStoredSecrets()).toBe("saved");
    expect(a.persistor.getState().superseded).toBe(false);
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

  it("does not drop a seed phrase another tab added", async () => {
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
    expect(
      describeSecretsChange(a.store.getState().accounts, entries.get(WEB_ACCOUNTS_KEY) ?? null)
    ).toBe("walletChanged");
  });

  it("writes nothing back after the wallet was removed in another tab", async () => {
    const { entries, a, b } = await openWalletInTwoTabs(fakeSecret("seed"));
    await b.persistor.purge();
    expect(Array.from(entries.keys())).toEqual([]);

    a.store.dispatch(accountsActions.setCurrent(SECOND.address.pkh));
    await a.persistor.flush();

    expect(Array.from(entries.keys())).toEqual([]);
    expect(a.persistor.getState().superseded).toBe(true);
  });
});

describe("describeSecretsChange", () => {
  const held = { seedPhrases: { seed: fakeSecret("old") }, secretKeys: { tz1: fakeSecret("old") } };

  it("tells a password change from a change of the wallet", () => {
    expect(
      describeSecretsChange(
        held,
        accountsRecord({ seed: fakeSecret("new") }, { tz1: fakeSecret("new") })
      )
    ).toBe("passwordChanged");
    expect(describeSecretsChange(held, accountsRecord({ seed: fakeSecret("new") }, {}))).toBe(
      "walletChanged"
    );
    expect(describeSecretsChange(held, "not a record")).toBe("walletChanged");
    expect(describeSecretsChange(held, null)).toBe("walletChanged");
  });
});
