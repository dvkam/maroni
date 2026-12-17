import {
  mockImplicitContact,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
} from "@maroni/core";
import { DECRYPTION_ERROR, type EncryptedData, encrypt } from "@maroni/crypto";
import MockDate from "mockdate";

import { prepareDesktopBackup } from "./backup";
import {
  sealDesktopWallet,
  serializeStoreBackup,
  useDownloadStoreBackupFile,
} from "./desktopBackup";
import { decryptBackupFile, readBackupFile } from "./encryptedBackupFile";
import { readStoredDesktopWallet } from "../persistence/desktopLayout";
import { type KeyValueStorage } from "../persistence/persistor";
import { createStorageKey, unwrapStorageKey, wrapStorageKey } from "../persistence/storageKey";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import {
  type MaroniStore,
  makePersistedStore,
  makeStore,
  openDesktopPersistence,
  persistStore,
} from "../store";
import { renderHook } from "../testUtils";

// Every encryption and decryption derives a key in 600k PBKDF2 iterations.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

const PASSWORD = "wallet password";
const FINGERPRINT = "5fd091e1";
const MNEMONIC_ACCOUNT = mockMnemonicAccount(0, {
  seedFingerPrint: FINGERPRINT,
  label: "Savings of Alice",
});
const LEDGER_ACCOUNT = mockLedgerAccount(1, "Ledger of Alice");
const CONTACT = mockImplicitContact(2, "Bob the contact");

let secret: EncryptedData;
beforeAll(async () => {
  secret = await encrypt("a seed phrase", PASSWORD);
});

const memoryStorage = (entries: Map<string, string>): KeyValueStorage => ({
  getItem: async key => Promise.resolve(entries.get(key) ?? null),
  setItem: async (key, value) => {
    entries.set(key, value);
    return Promise.resolve();
  },
  removeItem: async key => {
    entries.delete(key);
    return Promise.resolve();
  },
});

const addWallet = (store: MaroniStore, { mnemonic }: { mnemonic: boolean }) => {
  if (mnemonic) {
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: FINGERPRINT,
        accounts: [MNEMONIC_ACCOUNT],
        encryptedMnemonic: secret,
      })
    );
  }
  store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  store.dispatch(accountsActions.setDefaultAccount());
  store.dispatch(contactsActions.upsert(CONTACT));
};

// A store holding a wallet, persisted in the plain layout, and the records it wrote.
const plainWallet = async ({ mnemonic }: { mnemonic: boolean } = { mnemonic: true }) => {
  const entries = new Map<string, string>();
  const store = makePersistedStore(memoryStorage(entries));
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  addWallet(store, { mnemonic });
  await persistor.flush();
  persistor.pause();
  return { store, entries };
};

describe("serializeStoreBackup", () => {
  it("writes the store as the plain records an earlier desktop version saved, byte for byte", async () => {
    const { store, entries } = await plainWallet();

    expect(JSON.parse(serializeStoreBackup(store.getState()))).toEqual({
      "persist:accounts": entries.get("persist:accounts"),
      "persist:root": entries.get("persist:root"),
      user_requirements_nonce: null,
    });
  });

  it("leaves out the password and the wrapped storage key", async () => {
    const { store } = await plainWallet();
    const before = serializeStoreBackup(store.getState());
    const wrap = await wrapStorageKey(createStorageKey(), PASSWORD);

    store.dispatch(accountsActions.setStorageKey(wrap));
    store.dispatch(accountsActions.setPassword(PASSWORD));
    const text = serializeStoreBackup(store.getState());

    expect(text).toBe(before);
    expect(text).not.toContain("storageKey");
    expect(text).not.toContain(wrap.data);
    expect(text).not.toContain(PASSWORD);
  });

  it("restores like any plain backup file", async () => {
    const { store } = await plainWallet();

    const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));

    const accounts: unknown = JSON.parse(staged["persist:accounts"] ?? "null");
    expect(accounts).toMatchObject({ items: JSON.stringify([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]) });
  });
});

describe("useDownloadStoreBackupFile", () => {
  it("saves the store encrypted with the password, without the wrapped storage key", async () => {
    MockDate.set("2025-02-28T02:05:01.000Z");
    const { store } = await plainWallet();
    const wrap = await wrapStorageKey(createStorageKey(), PASSWORD);
    store.dispatch(accountsActions.setStorageKey(wrap));
    const { result } = renderHook(() => useDownloadStoreBackupFile(), { store });
    const link = document.createElement("a");
    vi.spyOn(link, "click").mockImplementation(() => {});
    vi.spyOn(document, "createElement").mockReturnValueOnce(link);

    try {
      await result.current(PASSWORD);
    } finally {
      MockDate.reset();
    }

    expect(link.download).toBe("MaroniBackup_2025-02-28.json");
    const text = decodeURIComponent(link.href.replace("data:text/json;charset=utf-8,", ""));
    const content = readBackupFile(text);
    if (!content.encrypted) {
      throw new Error("Expected an encrypted backup file");
    }
    const plain = await decryptBackupFile(content.file, PASSWORD);
    expect(plain).toBe(serializeStoreBackup(store.getState()));
    expect(plain).not.toContain("storageKey");
    expect(plain).not.toContain(wrap.data);
    expect(plain).toContain(MNEMONIC_ACCOUNT.label);
  });
});

// Opens sealed records as the desktop app does: unwraps the key with the password, then reads.
const openSealed = async (sealed: Readonly<Record<string, string | null>>, password: string) => {
  const entries = new Map(
    Object.entries(sealed).filter((entry): entry is [string, string] => entry[1] !== null)
  );
  const found = readStoredDesktopWallet({ getItem: key => entries.get(key) ?? null });
  if (found.kind !== "locked") {
    throw new Error(`Expected a locked wallet, found ${found.kind}`);
  }
  const store = makeStore();
  store.dispatch(accountsActions.setStorageKey(found.wrappedKey));
  const persistor = openDesktopPersistence(
    store,
    await unwrapStorageKey(found.wrappedKey, password),
    { storage: memoryStorage(entries) }
  );
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  persistor.pause();
  expect(persistor.getState().failed).toBe(false);
  return store.getState();
};

const watchStorage = () =>
  [localStorage, sessionStorage].flatMap(storage =>
    (["getItem", "setItem", "removeItem", "clear"] as const).map(method =>
      vi.spyOn(storage, method)
    )
  );

describe("sealDesktopWallet", () => {
  it("seals a staged wallet in memory, and it opens with the password", async () => {
    const { store } = await plainWallet();
    const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));
    const storageCalls = watchStorage();

    const sealed = await sealDesktopWallet(staged, PASSWORD);

    for (const call of storageCalls) {
      expect(call).not.toHaveBeenCalled();
    }
    const text = JSON.stringify(sealed);
    expect(text).not.toContain(MNEMONIC_ACCOUNT.label);
    expect(text).not.toContain(CONTACT.name);
    const state = await openSealed(sealed, PASSWORD);
    expect(state.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
    expect(state.accounts.seedPhrases).toEqual({ [FINGERPRINT]: secret });
    expect(state.contacts).toEqual(store.getState().contacts);
    await expect(unwrapStorageKey(state.accounts.storageKey!, "another password")).rejects.toThrow(
      DECRYPTION_ERROR
    );
  });

  it("refuses a password that does not open the wallet's seed phrases", async () => {
    const { store } = await plainWallet();
    const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));

    await expect(sealDesktopWallet(staged, "another password")).rejects.toThrow(DECRYPTION_ERROR);
  });

  it("seals a wallet of Ledger accounts only with the password chosen for it", async () => {
    const { store } = await plainWallet({ mnemonic: false });
    const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));

    const sealed = await sealDesktopWallet(staged, "a chosen password");

    const state = await openSealed(sealed, "a chosen password");
    expect(state.accounts.items).toEqual([LEDGER_ACCOUNT]);
  });

  it("checks the password against the first well-formed secret, past a malformed one", async () => {
    const { store } = await plainWallet();
    store.dispatch(
      accountsActions.addSecretKey({
        pkh: "tz1malformed",
        encryptedSecretKey: { iv: "not hex", salt: "", data: "" },
      })
    );
    const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));

    await expect(sealDesktopWallet(staged, "another password")).rejects.toThrow(DECRYPTION_ERROR);
    const state = await openSealed(await sealDesktopWallet(staged, PASSWORD), PASSWORD);
    expect(state.accounts.seedPhrases).toEqual({ [FINGERPRINT]: secret });
  });
});

describe("a wrapped storage key in a backup file", () => {
  it("is never staged, so it never reaches the restored store or storage", async () => {
    const { entries } = await plainWallet();
    const wrap = await wrapStorageKey(createStorageKey(), PASSWORD);
    const accounts = entries.get("persist:accounts") ?? "";
    // The plain accounts record with one more field, as a file could carry it.
    const withWrap = accounts.replace(
      /}$/,
      `,"storageKey":${JSON.stringify(JSON.stringify(wrap))}}`
    );
    expect(withWrap).toContain("storageKey");

    const staged = await prepareDesktopBackup(
      JSON.stringify({
        "persist:accounts": withWrap,
        "persist:root": entries.get("persist:root"),
        user_requirements_nonce: null,
      })
    );

    expect(staged["persist:accounts"]).toBe(accounts);
  });
});

it("restores a complete desktop wallet after its default secret-key account was removed", async () => {
  const store = makeStore();
  const removed = mockSecretKeyAccount(8);
  store.dispatch(accountsActions.addAccount(removed));
  store.dispatch(
    accountsActions.addSecretKey({ pkh: removed.address.pkh, encryptedSecretKey: secret })
  );
  store.dispatch(accountsActions.setDefaultAccount());
  addWallet(store, { mnemonic: true });
  store.dispatch(accountsActions.removeAccount(removed));

  expect(store.getState().accounts.defaultAccount?.address.pkh).toBe(removed.address.pkh);
  expect(store.getState().accounts.secretKeys[removed.address.pkh]).toBeUndefined();
  expect(store.getState().accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);

  const staged = await prepareDesktopBackup(serializeStoreBackup(store.getState()));
  const restored = await openSealed(await sealDesktopWallet(staged, PASSWORD), PASSWORD);
  expect(restored.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
  expect(restored.accounts.seedPhrases).toEqual({ [FINGERPRINT]: secret });
});
