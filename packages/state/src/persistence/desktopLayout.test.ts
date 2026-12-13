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
import { type KeyValueStorage } from "./persistor";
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
    withStorageKey = true,
    storage = memoryStorage(entries),
  }: { store?: MaroniStore; withStorageKey?: boolean; storage?: KeyValueStorage } = {}
) => {
  if (withStorageKey) {
    store.dispatch(accountsActions.setStorageKey(wrappedKey));
  }
  const persistor = openDesktopPersistence(store, key, { storage });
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

    const { store, persistor } = await openWallet(entries, { withStorageKey: false });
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

  it("opens nothing with another key and writes nothing over what it could not read", async () => {
    const entries = new Map<string, string>();
    const first = await openWallet(entries);
    addWallet(first.store);
    await first.persistor.flush();
    first.persistor.pause();
    const sealed = entries.get(DESKTOP_ACCOUNTS_KEY);

    const store = makeStore();
    store.dispatch(accountsActions.setStorageKey(wrappedKey));
    const persistor = openDesktopPersistence(store, createStorageKey(), {
      storage: memoryStorage(entries),
    });
    await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
    await persistor.flush();
    persistor.pause();

    expect(persistor.getState().failed).toBe(true);
    expect(store.getState().accounts.items).toEqual([]);
    expect(entries.get(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe(sealed);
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

  it("keeps a store without the wrapped key from writing the accounts record", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const entries = new Map<string, string>();
    try {
      const { store, persistor } = await openWallet(entries, { withStorageKey: false });
      addWallet(store);
      await persistor.flush();

      expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(false);
      expect(entries.has(DESKTOP_ROOT_KEY)).toBe(true);
      const logged: unknown[][] = error.mock.calls;
      const refusal = logged.find(
        ([message]) => message === `Failed to save ${DESKTOP_ACCOUNTS_KEY}:`
      )?.[1];
      expect(refusal instanceof Error ? refusal.message : refusal).toContain(
        "without its wrapped storage key"
      );

      // Once the store holds it, the record is written with it.
      store.dispatch(accountsActions.setStorageKey(wrappedKey));
      await persistor.flush();
      persistor.pause();
      expect(JSON.parse(fieldsOf(entries.get(DESKTOP_ACCOUNTS_KEY))["storageKey"]!)).toEqual(
        wrappedKey
      );
    } finally {
      error.mockRestore();
    }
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
      name: "a desktop accounts record without a wrapped key",
      entries: () => [
        [DESKTOP_ACCOUNTS_KEY, JSON.stringify({ items: "sealed" })],
        ["persist:accounts", earlierWithSecret()],
      ],
      expected: () => ({ kind: "unreadable" }),
    },
    {
      name: "a desktop accounts record whose wrapped key is damaged",
      entries: () => [[DESKTOP_ACCOUNTS_KEY, desktopAccounts({ ...wrappedKey, data: "not hex" })]],
      expected: () => ({ kind: "unreadable" }),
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
