import { mockImplicitContact, mockLedgerAccount, mockMnemonicAccount } from "@maroni/core";
import { type EncryptedData } from "@maroni/crypto";

import { isEnvelope } from "./cryptoEnvelope";
import {
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  type StoredDesktopWallet,
  guardDesktopAccountsWrites,
  readStoredDesktopWallet,
} from "./desktopLayout";
import { type KeyValueStorage, type PersistedRecordName } from "./persistor";
import { type WrappedStorageKey, createStorageKey, wrapStorageKey } from "./storageKey";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { type MaroniStore, makeStore, openDesktopPersistence } from "../store";

// The wrap derives a key twice in 600k PBKDF2 iterations.
vi.setConfig({ hookTimeout: 30_000 });

const PASSWORD = "desktop password";
// Stands in for a seed phrase encrypted with the password; nothing here decrypts it.
const SECRET: EncryptedData = { iv: "0a".repeat(12), salt: "0b".repeat(32), data: "0c".repeat(40) };
const FINGERPRINT = "5fd091e1";
const MNEMONIC_ACCOUNT = mockMnemonicAccount(0, {
  seedFingerPrint: FINGERPRINT,
  label: "Savings of Alice",
});
const LEDGER_ACCOUNT = mockLedgerAccount(1, "Ledger of Alice");
const CONTACT = mockImplicitContact(2, "Bob the contact");

let key: string;
let wrappedKey: WrappedStorageKey;
beforeAll(async () => {
  key = createStorageKey();
  wrappedKey = await wrapStorageKey(key, PASSWORD);
});

const memoryStorage = (entries: Map<string, string>): KeyValueStorage => ({
  getItem: async storageKey => Promise.resolve(entries.get(storageKey) ?? null),
  setItem: async (storageKey, value) => {
    entries.set(storageKey, value);
    return Promise.resolve();
  },
  removeItem: async storageKey => {
    entries.delete(storageKey);
    return Promise.resolve();
  },
});

// Opens the wallet in `entries` as the desktop app does once it holds the key: the wrapped key
// goes into the store first.
const openWallet = async (
  entries: Map<string, string>,
  {
    store = makeStore(),
    storage = memoryStorage(entries),
    withKey = key,
    onRestoreError,
  }: {
    store?: MaroniStore;
    storage?: KeyValueStorage;
    withKey?: string;
    onRestoreError?: (error: unknown, record: PersistedRecordName) => void;
  } = {}
) => {
  store.dispatch(accountsActions.setStorageKey(wrappedKey));
  const persistor = openDesktopPersistence(store, withKey, { storage, onRestoreError });
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

const addWallet = (store: MaroniStore) => {
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: FINGERPRINT,
      accounts: [MNEMONIC_ACCOUNT],
      encryptedMnemonic: SECRET,
    })
  );
  store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  store.dispatch(accountsActions.setDefaultAccount());
  store.dispatch(contactsActions.upsert(CONTACT));
};

const fieldsOf = (text: string | undefined): Record<string, string> => {
  const parsed: unknown = JSON.parse(text ?? "null");
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Expected a stored record");
  }
  return Object.fromEntries(Object.entries(parsed).map(([field, value]) => [field, String(value)]));
};

const plainEarlierAccounts = (items: unknown[], seedPhrases: object = {}, secretKeys = {}) =>
  JSON.stringify({
    items: JSON.stringify(items),
    seedPhrases: JSON.stringify(seedPhrases),
    secretKeys: JSON.stringify(secretKeys),
    _persist: JSON.stringify({ version: 1, rehydrated: true }),
  });

describe("the desktop layout", () => {
  it("stores the wallet and opens it again with the key", async () => {
    const entries = new Map<string, string>();
    const first = await openWallet(entries);
    addWallet(first.store);
    await first.persistor.flush();
    first.persistor.pause();

    const { store, persistor } = await openWallet(entries);
    persistor.pause();

    expect(persistor.getState().failed).toBe(false);
    const { accounts, contacts } = store.getState();
    expect(accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
    expect(accounts.seedPhrases).toEqual({ [FINGERPRINT]: SECRET });
    expect(accounts.storageKey).toEqual(wrappedKey);
    expect(accounts.defaultAccount?.address).toEqual(MNEMONIC_ACCOUNT.address);
    expect(contacts).toEqual(first.store.getState().contacts);
  });

  it("keeps only the wrapped key, the encrypted secrets and the version marker plain", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await openWallet(entries);
    addWallet(store);
    await persistor.flush();
    persistor.pause();

    expect([...entries.keys()].toSorted()).toEqual([DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY]);
    const accounts = fieldsOf(entries.get(DESKTOP_ACCOUNTS_KEY));
    const root = fieldsOf(entries.get(DESKTOP_ROOT_KEY));
    const plainAccountsFields = Object.keys(accounts).filter(
      field => !isEnvelope(accounts[field]!)
    );
    const plainRootFields = Object.keys(root).filter(field => !isEnvelope(root[field]!));
    expect(plainAccountsFields.toSorted()).toEqual([
      "_persist",
      "secretKeys",
      "seedPhrases",
      "storageKey",
    ]);
    expect(plainRootFields).toEqual(["_persist"]);
    expect(Object.keys(accounts)).toEqual(expect.arrayContaining(["items", "defaultAccount"]));
    expect(Object.keys(root)).toEqual(expect.arrayContaining(["contacts", "networks"]));
    expect(JSON.parse(accounts["storageKey"]!)).toEqual(wrappedKey);
    expect(JSON.parse(accounts["seedPhrases"]!)).toEqual({ [FINGERPRINT]: SECRET });
    // No name, address or public key of an account or contact can be read.
    const stored = [...entries.values()].join("\n");
    for (const readable of [
      MNEMONIC_ACCOUNT.label,
      MNEMONIC_ACCOUNT.address.pkh,
      MNEMONIC_ACCOUNT.pk,
      LEDGER_ACCOUNT.label,
      LEDGER_ACCOUNT.address.pkh,
      CONTACT.name,
      CONTACT.pkh,
      key,
    ]) {
      expect(stored).not.toContain(readable);
    }
  });

  it("opens nothing with another key, and leaves the accounts record exactly as it was", async () => {
    const entries = new Map<string, string>();
    const first = await openWallet(entries);
    addWallet(first.store);
    await first.persistor.flush();
    first.persistor.pause();
    const sealedAccounts = entries.get(DESKTOP_ACCOUNTS_KEY);
    const sealedRoot = entries.get(DESKTOP_ROOT_KEY);
    const onRestoreError = vi.fn<(error: unknown, record: PersistedRecordName) => void>();

    const { store, persistor } = await openWallet(entries, {
      withKey: createStorageKey(),
      onRestoreError,
    });
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(7)));
    await persistor.flush();
    persistor.pause();

    expect(persistor.getState()).toMatchObject({
      failed: true,
      failedRecords: ["root", "accounts"],
    });
    expect(onRestoreError.mock.calls.map(([, record]) => record)).toEqual(["root", "accounts"]);
    expect(store.getState().accounts.items).toEqual([mockMnemonicAccount(7)]);
    // The accounts record: not copied, never written over.
    expect(entries.get(DESKTOP_ACCOUNTS_KEY)).toBe(sealedAccounts);
    expect(entries.has(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe(false);
    // The root record, as before: copied aside, then written from the store.
    expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(sealedRoot);
    expect(entries.get(DESKTOP_ROOT_KEY)).not.toBe(sealedRoot);
  });

  it("leaves an accounts record with one damaged field as it is, and still opens the root", async () => {
    const entries = new Map<string, string>();
    const first = await openWallet(entries);
    addWallet(first.store);
    await first.persistor.flush();
    first.persistor.pause();
    const fields = fieldsOf(entries.get(DESKTOP_ACCOUNTS_KEY));
    // One sealed field in the place of another does not open under that name.
    const damaged = JSON.stringify({ ...fields, items: fields["alerts"] });
    entries.set(DESKTOP_ACCOUNTS_KEY, damaged);

    const { store, persistor } = await openWallet(entries);
    await persistor.flush();
    persistor.pause();

    expect(persistor.getState().failedRecords).toEqual(["accounts"]);
    expect(entries.get(DESKTOP_ACCOUNTS_KEY)).toBe(damaged);
    expect(entries.has(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe(false);
    expect(store.getState().contacts).toEqual(first.store.getState().contacts);
  });

  it("never reads or removes the plain records of an earlier version", async () => {
    const plain = plainEarlierAccounts([mockMnemonicAccount(5)]);
    const entries = new Map([
      ["persist:accounts", plain],
      ["persist:root", "{}"],
    ]);
    const storage = memoryStorage(entries);
    const getItem = vi.spyOn(storage, "getItem");
    const removeItem = vi.spyOn(storage, "removeItem");

    const { store, persistor } = await openWallet(entries, { storage });
    addWallet(store);
    await persistor.flush();
    persistor.pause();

    const read = getItem.mock.calls.map(([readKey]) => readKey);
    expect(read).not.toContain("persist:accounts");
    expect(read).not.toContain("persist:root");
    expect(removeItem).not.toHaveBeenCalled();
    expect(entries.get("persist:accounts")).toBe(plain);
    expect(entries.get("persist:root")).toBe("{}");
    expect(store.getState().accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
  });

  it("keeps the wrapped key in the stored record after every account is removed and the store reset", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await openWallet(entries);
    addWallet(store);
    await persistor.flush();

    store.dispatch({ type: "RESET_ALL" });
    store.dispatch(accountsActions.reset());
    await persistor.flush();
    persistor.pause();

    expect(store.getState().accounts.items).toEqual([]);
    expect(readStoredDesktopWallet({ getItem: read => entries.get(read) ?? null })).toEqual({
      kind: "locked",
      wrappedKey,
    });
  });
});

describe("the write guard", () => {
  it("refuses an accounts record without the wrapped key, and lets everything else through", async () => {
    const entries = new Map<string, string>();
    const guarded = guardDesktopAccountsWrites({ ...memoryStorage(entries), synchronous: true });

    expect(() => guarded.setItem(DESKTOP_ACCOUNTS_KEY, JSON.stringify({ items: "[]" }))).toThrow(
      "without its wrapped storage key"
    );
    expect(() =>
      guarded.setItem(
        DESKTOP_ACCOUNTS_KEY,
        JSON.stringify({ items: "[]", storageKey: JSON.stringify({ iv: "zz" }) })
      )
    ).toThrow("without its wrapped storage key");
    await guarded.setItem(DESKTOP_ROOT_KEY, "{}");
    await guarded.setItem(
      DESKTOP_ACCOUNTS_KEY,
      JSON.stringify({ items: "[]", storageKey: JSON.stringify(wrappedKey) })
    );

    expect([...entries.keys()]).toEqual([DESKTOP_ROOT_KEY, DESKTOP_ACCOUNTS_KEY]);
    expect(guarded.synchronous).toBe(true);
  });

  it("is never reached by a store without the wrapped key: opening one throws", () => {
    const entries = new Map<string, string>();
    const storage = memoryStorage(entries);
    const getItem = vi.spyOn(storage, "getItem");

    expect(() => openDesktopPersistence(makeStore(), key, { storage })).toThrow(
      "before the store holds its wrapped storage key"
    );
    expect(getItem).not.toHaveBeenCalled();
    expect(entries.size).toBe(0);
  });
});

const desktopAccounts = (storageKey: unknown) =>
  JSON.stringify({ items: "sealed", storageKey: JSON.stringify(storageKey) });
const earlierWithSecret = () =>
  plainEarlierAccounts([MNEMONIC_ACCOUNT], { [FINGERPRINT]: SECRET }, {});

describe("readStoredDesktopWallet", () => {
  const cases: {
    name: string;
    entries: () => [string, string][];
    expected: () => StoredDesktopWallet;
  }[] = [
    { name: "nothing stored", entries: () => [], expected: () => ({ kind: "none" }) },
    {
      name: "plain records without accounts",
      entries: () => [
        ["persist:root", "{}"],
        ["persist:accounts", plainEarlierAccounts([])],
      ],
      expected: () => ({ kind: "none" }),
    },
    {
      name: "a plain accounts record that is not JSON",
      entries: () => [["persist:accounts", "{not json"]],
      expected: () => ({ kind: "none" }),
    },
    {
      name: "an earlier wallet with a seed phrase",
      entries: () => [["persist:accounts", earlierWithSecret()]],
      expected: () => ({ kind: "earlier", passwordCheck: SECRET }),
    },
    {
      name: "an earlier wallet with a secret key, checked before seed phrases",
      entries: () => [
        [
          "persist:accounts",
          plainEarlierAccounts(
            [MNEMONIC_ACCOUNT],
            { [FINGERPRINT]: SECRET },
            { tz1secret: { ...SECRET, iv: "0d".repeat(12) } }
          ),
        ],
      ],
      expected: () => ({ kind: "earlier", passwordCheck: { ...SECRET, iv: "0d".repeat(12) } }),
    },
    {
      name: "an earlier wallet of Ledger accounts only",
      entries: () => [["persist:accounts", plainEarlierAccounts([LEDGER_ACCOUNT])]],
      expected: () => ({ kind: "earlier", passwordCheck: null }),
    },
    {
      name: "a desktop wallet",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, desktopAccounts(wrappedKey)]],
      expected: () => ({ kind: "locked", wrappedKey }),
    },
    {
      name: "a desktop wallet next to plain records without accounts",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts(wrappedKey)],
        ["persist:root", "{}"],
      ],
      expected: () => ({ kind: "locked", wrappedKey }),
    },
    {
      name: "a desktop wallet next to a plain wallet with accounts",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts(wrappedKey)],
        ["persist:accounts", earlierWithSecret()],
      ],
      expected: () => ({ kind: "unfinished", wrappedKey }),
    },
    {
      name: "a desktop accounts record without a wrapped key, and a plain wallet beside it",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, JSON.stringify({ items: "sealed" })],
        ["persist:accounts", earlierWithSecret()],
      ],
      expected: () => ({ kind: "earlier", passwordCheck: SECRET }),
    },
    {
      name: "a desktop accounts record without a wrapped key alone",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, JSON.stringify({ items: "sealed" })]],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a desktop accounts record whose wrapped key is damaged",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, data: "not hex" })]],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a wrapped key with fewer iterations than any wrap is made with",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, iterations: 1000 })]],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a wrapped key with more iterations than are ever derived",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, iterations: 10_000_001 })],
      ],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a wrapped key with an IV of the wrong size",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, iv: "00".repeat(16) })],
      ],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a wrapped key with a salt of the wrong size",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, salt: "00".repeat(16) })],
      ],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a wrapped key too short to hold the tag",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, data: "00".repeat(16) })],
      ],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "an earlier wallet whose first secret is malformed",
      entries: () => [
        [
          "persist:accounts",
          plainEarlierAccounts(
            [MNEMONIC_ACCOUNT],
            { [FINGERPRINT]: SECRET },
            { tz1broken: { iv: "not hex", salt: "", data: "" }, tz1partial: { iv: "0a" } }
          ),
        ],
      ],
      expected: () => ({ kind: "earlier", passwordCheck: SECRET }),
    },
    {
      name: "an earlier wallet whose only secret is malformed",
      entries: () => [
        [
          "persist:accounts",
          plainEarlierAccounts([MNEMONIC_ACCOUNT], { [FINGERPRINT]: { iv: 1 } }),
        ],
      ],
      expected: () => ({ kind: "earlier", passwordCheck: null }),
    },
    {
      name: "a desktop accounts record that is not JSON",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, "{cut sho"]],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a desktop root record alone",
      entries: () => [[DESKTOP_ROOT_KEY, JSON.stringify({ contacts: "sealed" })]],
      expected: () => ({ kind: "none" }),
    },
  ];

  it.each(cases)("finds $name, and writes nothing", ({ entries, expected }) => {
    const stored = new Map(entries());
    const before = new Map(stored);
    const storage = {
      getItem: vi.fn((read: string) => stored.get(read) ?? null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };

    expect(readStoredDesktopWallet(storage)).toEqual(expected());
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(stored).toEqual(before);
  });
});
