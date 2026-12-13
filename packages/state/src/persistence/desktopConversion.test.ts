import { mockImplicitContact, mockLedgerAccount, mockMnemonicAccount } from "@maroni/core";
import { type EncryptedData, encrypt } from "@maroni/crypto";

import {
  type ConversionResult,
  DesktopConversionError,
  convertEarlierWallet,
} from "./desktopConversion";
import { DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY, readStoredDesktopWallet } from "./desktopLayout";
import { type KeyValueStorage } from "./persistor";
import {
  type WrappedStorageKey,
  createStorageKey,
  unwrapStorageKey,
  wrapStorageKey,
} from "./storageKey";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { makePersistedStore, makeStore, openDesktopPersistence, persistStore } from "../store";

// A wrap and an unwrap each derive a key in 600k PBKDF2 iterations.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

const PASSWORD = "desktop password";
const FINGERPRINT = "5fd091e1";
const MNEMONIC_ACCOUNT = mockMnemonicAccount(0, {
  seedFingerPrint: FINGERPRINT,
  label: "Savings of Alice",
});
const LEDGER_ACCOUNT = mockLedgerAccount(1, "Ledger of Alice");
const CONTACT = mockImplicitContact(2, "Bob the contact");
const PLAIN_ACCOUNTS = "persist:accounts";
const PLAIN_ROOT = "persist:root";

let secret: EncryptedData;
// The key and wrap the vault would make for an earlier wallet. Made once: each wrap takes a while.
let key: string;
let wrappedKey: WrappedStorageKey;
let earlier: Map<string, string>;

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

// A wallet as an earlier desktop version stored it: plain JSON under `persist:*`.
const storeEarlierWallet = async (
  accounts: { mnemonic: boolean; label?: string } = { mnemonic: true }
): Promise<Map<string, string>> => {
  const entries = new Map<string, string>();
  const store = makePersistedStore(memoryStorage(entries));
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  if (accounts.mnemonic) {
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: FINGERPRINT,
        accounts: [MNEMONIC_ACCOUNT],
        encryptedMnemonic: secret,
      })
    );
  }
  store.dispatch(
    accountsActions.addAccount(mockLedgerAccount(1, accounts.label ?? LEDGER_ACCOUNT.label))
  );
  store.dispatch(accountsActions.setDefaultAccount());
  store.dispatch(contactsActions.upsert(CONTACT));
  await persistor.flush();
  persistor.pause();
  return entries;
};

beforeAll(async () => {
  secret = await encrypt("a seed phrase", PASSWORD);
  key = createStorageKey();
  wrappedKey = await wrapStorageKey(key, PASSWORD);
  earlier = await storeEarlierWallet();
});

const syncView = (entries: Map<string, string>) => ({
  getItem: (storageKey: string) => entries.get(storageKey) ?? null,
});

// The text of a stored record with some of its stored fields replaced or added.
const recordWith = (text: string | undefined, changes: Record<string, unknown>): string => {
  const fields: unknown = JSON.parse(text ?? "{}");
  if (typeof fields !== "object" || fields === null) {
    throw new Error("Expected a stored record");
  }
  return JSON.stringify({ ...fields, ...changes });
};

/**
 * What the desktop vault does at an unlock: finds what is stored and, for an earlier or
 * unfinished wallet, runs the conversion with the key it has. For an earlier wallet the key is a
 * new one (the same one in every test, to save key derivations); for an unfinished one it is the
 * key the stored wrap opens to.
 */
const unlock = async (
  entries: Map<string, string>,
  storage: KeyValueStorage = memoryStorage(entries)
): Promise<ConversionResult> => {
  const found = readStoredDesktopWallet(syncView(entries));
  if (found.kind === "earlier") {
    return convertEarlierWallet(storage, key, wrappedKey);
  }
  if (found.kind === "unfinished") {
    expect(found.wrappedKey).toEqual(wrappedKey);
    return convertEarlierWallet(storage, key, found.wrappedKey);
  }
  throw new Error(`Nothing to convert: ${found.kind}`);
};

// Opens the desktop wallet in `entries` with the password, and returns what it holds. A wallet
// with a plain one beside it is opened once the conversion has kept that one.
const openWithPassword = async (entries: Map<string, string>) => {
  const found = readStoredDesktopWallet(syncView(entries));
  if (found.kind !== "locked" && found.kind !== "unfinished") {
    throw new Error(`Expected a desktop wallet, found ${found.kind}`);
  }
  const store = makeStore();
  store.dispatch(accountsActions.setStorageKey(found.wrappedKey));
  const persistor = openDesktopPersistence(
    store,
    await unwrapStorageKey(found.wrappedKey, PASSWORD),
    { storage: memoryStorage(entries) }
  );
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  await persistor.flush();
  persistor.pause();
  expect(persistor.getState().failed).toBe(false);
  return store.getState();
};

const expectEarlierWalletOpens = async (entries: Map<string, string>) => {
  const state = await openWithPassword(entries);
  expect(state.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
  expect(state.accounts.seedPhrases).toEqual({ [FINGERPRINT]: secret });
  expect(state.accounts.defaultAccount?.address).toEqual(MNEMONIC_ACCOUNT.address);
  expect(state.contacts).toEqual({ [CONTACT.pkh]: CONTACT });
  expect(state.accounts).not.toHaveProperty("convertedFrom");
};

type Operation = "getItem" | "setItem" | "removeItem";

// The storage of `entries`, calling `before` ahead of every operation.
const watchedStorage = (
  entries: Map<string, string>,
  before: (operation: Operation, storageKey: string) => void
): KeyValueStorage => {
  const inner = memoryStorage(entries);
  return {
    getItem: async storageKey => {
      before("getItem", storageKey);
      const value = await inner.getItem(storageKey);
      return value;
    },
    setItem: async (storageKey, value) => {
      before("setItem", storageKey);
      await inner.setItem(storageKey, value);
    },
    removeItem: async storageKey => {
      before("removeItem", storageKey);
      await inner.removeItem(storageKey);
    },
  };
};

/**
 * A storage that stops, like an app that is closed, at the `nth` call (from 1) of `operation`
 * on `storageKey`: that call and every later one throw.
 */
const stoppingStorage = (
  entries: Map<string, string>,
  stopAt: { operation: Operation; storageKey: string; nth?: number }
): KeyValueStorage => {
  let calls = 0;
  let stopped = false;
  return watchedStorage(entries, (operation, storageKey) => {
    if (operation === stopAt.operation && storageKey === stopAt.storageKey) {
      calls += 1;
      if (calls === (stopAt.nth ?? 1)) {
        stopped = true;
      }
    }
    if (stopped) {
      throw new Error("The app stopped.");
    }
  });
};

describe("convertEarlierWallet", () => {
  it("encrypts an earlier wallet, reads it back, then removes the plain records", async () => {
    const entries = new Map(earlier);
    const order: string[] = [];
    const storage = watchedStorage(entries, (operation, storageKey) => {
      order.push(`${operation} ${storageKey}`);
    });

    await expect(unlock(entries, storage)).resolves.toEqual({
      kind: "converted",
      plainRootLeft: null,
      droppedAccountsFields: [],
      setAside: [],
    });

    // It reads what is stored; writes accounts first, then root; reads both back; and removes the
    // plain root before the plain accounts.
    expect(order.slice(0, 4).every(entry => entry.startsWith("getItem"))).toBe(true);
    expect(order.slice(4)).toEqual([
      `setItem ${DESKTOP_ACCOUNTS_KEY}`,
      `setItem ${DESKTOP_ROOT_KEY}`,
      `getItem ${DESKTOP_ACCOUNTS_KEY}`,
      `getItem ${DESKTOP_ROOT_KEY}`,
      `removeItem ${PLAIN_ROOT}`,
      `removeItem ${PLAIN_ACCOUNTS}`,
    ]);
    expect([...entries.keys()].toSorted()).toEqual([DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY]);
    const stored = [...entries.values()].join("\n");
    expect(stored).not.toContain(MNEMONIC_ACCOUNT.label);
    expect(stored).not.toContain(CONTACT.name);
    await expectEarlierWalletOpens(entries);
  });

  it("converts a wallet of Ledger accounts only, which has no password yet", async () => {
    const entries = await storeEarlierWallet({ mnemonic: false });
    expect(readStoredDesktopWallet(syncView(entries))).toEqual({
      kind: "earlier",
      passwordCheck: null,
    });

    await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });

    const state = await openWithPassword(entries);
    expect(state.accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(state.contacts).toEqual({ [CONTACT.pkh]: CONTACT });
  });

  it("does nothing where no plain wallet is stored", async () => {
    const entries = new Map([[PLAIN_ROOT, earlier.get(PLAIN_ROOT) ?? ""]]);

    await expect(convertEarlierWallet(memoryStorage(entries), key, wrappedKey)).resolves.toEqual({
      kind: "nothingToConvert",
    });
    expect([...entries.keys()]).toEqual([PLAIN_ROOT]);
  });

  it("keeps a desktop root record that no accounts record opens, under a key of its own", async () => {
    const stray = JSON.stringify({ contacts: "sealed with a key that is gone" });
    const entries = new Map([...earlier, [DESKTOP_ROOT_KEY, stray]]);

    await expect(unlock(entries)).resolves.toMatchObject({
      kind: "converted",
      setAside: [`${DESKTOP_ROOT_KEY}:unreadable`],
    });

    expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(stray);
    await expectEarlierWalletOpens(entries);
  });

  describe("plain records that cannot be read", () => {
    it.each([
      { name: "is not JSON", root: () => "{cut sho" },
      {
        name: "has a field that is not a string of JSON",
        root: () => recordWith(earlier.get(PLAIN_ROOT), { contacts: { [CONTACT.pkh]: CONTACT } }),
      },
      {
        name: "has a field that is broken JSON",
        root: () => recordWith(earlier.get(PLAIN_ROOT), { contacts: "{" }),
      },
    ])("converts the accounts and leaves a plain root that $name where it is", async ({ root }) => {
      const damaged = root();
      const entries = new Map([...earlier, [PLAIN_ROOT, damaged]]);

      await expect(unlock(entries)).resolves.toEqual({
        kind: "converted",
        plainRootLeft: "unreadable",
        droppedAccountsFields: [],
        setAside: [],
      });

      expect(entries.get(PLAIN_ROOT)).toBe(damaged);
      expect(entries.has(PLAIN_ACCOUNTS)).toBe(false);
      expect(entries.has(DESKTOP_ROOT_KEY)).toBe(false);
      expect(readStoredDesktopWallet(syncView(entries)).kind).toBe("locked");
      const state = await openWithPassword(entries);
      expect(state.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
      expect(state.accounts.seedPhrases).toEqual({ [FINGERPRINT]: secret });
      expect(state.contacts).toEqual({});
    });

    it("leaves out an accounts field the wallet can do without, and says which", async () => {
      const entries = new Map([
        ...earlier,
        [PLAIN_ACCOUNTS, recordWith(earlier.get(PLAIN_ACCOUNTS), { alerts: "{broken" })],
      ]);

      await expect(unlock(entries)).resolves.toEqual({
        kind: "converted",
        plainRootLeft: null,
        droppedAccountsFields: ["alerts"],
        setAside: [],
      });

      const state = await openWithPassword(entries);
      expect(state.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
      expect(state.accounts.alerts).toEqual({
        isSocialLoginWarningShown: false,
        isExtensionsWarningShown: false,
      });
    });

    it.each([
      { field: "seedPhrases", stored: "{broken" },
      { field: "secretKeys", stored: JSON.stringify(["not", "a", "record"]) },
      { field: "_persist", stored: "{broken" },
    ])(
      "converts nothing when the essential field $field cannot be read",
      async ({ field, stored }) => {
        const entries = new Map([
          ...earlier,
          [PLAIN_ACCOUNTS, recordWith(earlier.get(PLAIN_ACCOUNTS), { [field]: stored })],
        ]);
        const before = new Map(entries);

        await expect(unlock(entries)).rejects.toMatchObject({ step: "seal" });

        expect(entries).toEqual(before);
      }
    );
  });

  describe("desktop records that nothing opens", () => {
    it("sets aside a desktop accounts record without a usable wrap beside a plain wallet", async () => {
      const damagedAccounts = JSON.stringify({ items: "sealed", storageKey: "{cut" });
      const damagedRoot = JSON.stringify({ contacts: "sealed" });
      const entries = new Map([
        ...earlier,
        [DESKTOP_ACCOUNTS_KEY, damagedAccounts],
        [DESKTOP_ROOT_KEY, damagedRoot],
      ]);
      expect(readStoredDesktopWallet(syncView(entries)).kind).toBe("earlier");

      await expect(unlock(entries)).resolves.toMatchObject({
        kind: "converted",
        setAside: [`${DESKTOP_ACCOUNTS_KEY}:unreadable`, `${DESKTOP_ROOT_KEY}:unreadable`],
      });

      expect(entries.get(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe(damagedAccounts);
      expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(damagedRoot);
      await expectEarlierWalletOpens(entries);
    });

    it("uses the next free key when the first one holds another copy", async () => {
      const damagedAccounts = JSON.stringify({ items: "sealed" });
      const stray = JSON.stringify({ contacts: "sealed with a key that is gone" });
      const entries = new Map([
        ...earlier,
        [DESKTOP_ACCOUNTS_KEY, damagedAccounts],
        [DESKTOP_ROOT_KEY, stray],
        [`${DESKTOP_ACCOUNTS_KEY}:unreadable`, "an older copy"],
        [`${DESKTOP_ROOT_KEY}:unreadable`, "an older copy"],
        [`${DESKTOP_ROOT_KEY}:unreadable:2`, "another older copy"],
      ]);

      await expect(unlock(entries)).resolves.toMatchObject({
        kind: "converted",
        setAside: [`${DESKTOP_ACCOUNTS_KEY}:unreadable:2`, `${DESKTOP_ROOT_KEY}:unreadable:3`],
      });

      expect(entries.get(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe("an older copy");
      expect(entries.get(`${DESKTOP_ACCOUNTS_KEY}:unreadable:2`)).toBe(damagedAccounts);
      expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable:2`)).toBe("another older copy");
      expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable:3`)).toBe(stray);
      await expectEarlierWalletOpens(entries);
    });

    it("removes a stray desktop root once its copy is kept, where there is no plain root", async () => {
      const stray = JSON.stringify({ contacts: "sealed with a key that is gone" });
      const entries = new Map([...earlier, [DESKTOP_ROOT_KEY, stray]]);
      entries.delete(PLAIN_ROOT);

      await expect(unlock(entries)).resolves.toMatchObject({
        kind: "converted",
        plainRootLeft: null,
      });

      expect(entries.has(DESKTOP_ROOT_KEY)).toBe(false);
      expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(stray);
      const state = await openWithPassword(entries);
      expect(state.accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
    });

    it.each([
      {
        name: "the copy fails to be written",
        stopAt: "setItem" as const,
        storageKey: `${DESKTOP_ROOT_KEY}:unreadable`,
      },
      {
        name: "the stray is about to be removed",
        stopAt: "removeItem" as const,
        storageKey: DESKTOP_ROOT_KEY,
      },
    ])("converges after a stop while setting aside, when $name", async ({ stopAt, storageKey }) => {
      const stray = JSON.stringify({ contacts: "sealed with a key that is gone" });
      const entries = new Map([...earlier, [DESKTOP_ROOT_KEY, stray]]);

      await expect(
        unlock(entries, stoppingStorage(entries, { operation: stopAt, storageKey }))
      ).rejects.toBeInstanceOf(DesktopConversionError);
      expect(entries.get(PLAIN_ACCOUNTS)).toBe(earlier.get(PLAIN_ACCOUNTS));
      expect(entries.get(DESKTOP_ROOT_KEY)).toBe(stray);
      expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(false);

      await expect(unlock(entries)).resolves.toMatchObject({
        kind: "converted",
        setAside: [`${DESKTOP_ROOT_KEY}:unreadable`],
      });

      // One copy, however often the step ran.
      expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(stray);
      expect(entries.has(`${DESKTOP_ROOT_KEY}:unreadable:2`)).toBe(false);
      await expectEarlierWalletOpens(entries);
    });
  });

  it("keeps the converted root when an earlier version stored a new plain root after a stop", async () => {
    const entries = new Map(earlier);
    // The conversion stopped after removing the plain root, before the plain accounts.
    await expect(
      unlock(
        entries,
        stoppingStorage(entries, { operation: "removeItem", storageKey: PLAIN_ACCOUNTS })
      )
    ).rejects.toBeInstanceOf(DesktopConversionError);
    // A downgrade: the earlier version reads the plain accounts and stores a root of defaults.
    const defaultRoot = (await storeEarlierWallet({ mnemonic: false })).get(PLAIN_ROOT) ?? "";
    const withoutContacts = recordWith(defaultRoot, { contacts: "{}" });
    entries.set(PLAIN_ROOT, withoutContacts);
    expect(readStoredDesktopWallet(syncView(entries)).kind).toBe("unfinished");

    await expect(unlock(entries)).resolves.toEqual({
      kind: "converted",
      plainRootLeft: "differs",
      droppedAccountsFields: [],
      setAside: [],
    });

    expect(entries.get(PLAIN_ROOT)).toBe(withoutContacts);
    expect(entries.has(PLAIN_ACCOUNTS)).toBe(false);
    await expectEarlierWalletOpens(entries);
  });

  it("converts records of an older version, which the migrations bring up to date on open", async () => {
    const unverified = { ...MNEMONIC_ACCOUNT, isVerified: false };
    const entries = new Map([
      ...earlier,
      [
        PLAIN_ACCOUNTS,
        recordWith(earlier.get(PLAIN_ACCOUNTS), {
          items: JSON.stringify([unverified, LEDGER_ACCOUNT]),
          _persist: JSON.stringify({ version: 7, rehydrated: true }),
        }),
      ],
    ]);

    await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });

    // Migration 8 of the accounts marks seed phrase accounts as verified.
    const state = await openWithPassword(entries);
    expect(state.accounts.items).toEqual([{ ...unverified, isVerified: true }, LEDGER_ACCOUNT]);
  });

  describe("stopped or failing at any point, converges once run again", () => {
    const cases: {
      name: string;
      stopAt: Parameters<typeof stoppingStorage>[1];
      foundAfter: "earlier" | "unfinished";
      plainRootKept: boolean;
    }[] = [
      {
        name: "a failing write of the accounts record",
        stopAt: { operation: "setItem", storageKey: DESKTOP_ACCOUNTS_KEY },
        foundAfter: "earlier",
        plainRootKept: true,
      },
      {
        name: "a stop after the accounts write",
        stopAt: { operation: "setItem", storageKey: DESKTOP_ROOT_KEY },
        foundAfter: "unfinished",
        plainRootKept: true,
      },
      {
        name: "a stop after the root write",
        // The first read is the one at the start; the second is the read-back.
        stopAt: { operation: "getItem", storageKey: DESKTOP_ACCOUNTS_KEY, nth: 2 },
        foundAfter: "unfinished",
        plainRootKept: true,
      },
      {
        name: "a failing read-back",
        stopAt: { operation: "getItem", storageKey: DESKTOP_ROOT_KEY, nth: 2 },
        foundAfter: "unfinished",
        plainRootKept: true,
      },
      {
        name: "a stop after the read-back",
        stopAt: { operation: "removeItem", storageKey: PLAIN_ROOT },
        foundAfter: "unfinished",
        plainRootKept: true,
      },
      {
        name: "a stop between the two removals",
        stopAt: { operation: "removeItem", storageKey: PLAIN_ACCOUNTS },
        foundAfter: "unfinished",
        plainRootKept: false,
      },
    ];

    it.each(cases)("after $name", async ({ stopAt, foundAfter, plainRootKept }) => {
      const entries = new Map(earlier);

      const failure = await unlock(entries, stoppingStorage(entries, stopAt)).catch(
        (error: unknown) => error
      );

      expect(failure).toBeInstanceOf(DesktopConversionError);
      // Nothing removed early: the plain accounts record is there, and the plain root unless both
      // encrypted records had been read back.
      expect(entries.get(PLAIN_ACCOUNTS)).toBe(earlier.get(PLAIN_ACCOUNTS));
      expect(entries.get(PLAIN_ROOT)).toBe(plainRootKept ? earlier.get(PLAIN_ROOT) : undefined);
      expect(readStoredDesktopWallet(syncView(entries)).kind).toBe(foundAfter);

      await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });

      expect(entries.has(PLAIN_ACCOUNTS)).toBe(false);
      expect(entries.has(PLAIN_ROOT)).toBe(false);
      await expectEarlierWalletOpens(entries);
    });

    it("after a read-back that finds other data than was written", async () => {
      const entries = new Map(earlier);
      const storage = memoryStorage(entries);
      const getItem = storage.getItem;
      let reads = 0;
      vi.spyOn(storage, "getItem").mockImplementation(async storageKey => {
        const text = await getItem(storageKey);
        if (storageKey === DESKTOP_ACCOUNTS_KEY) {
          reads += 1;
        }
        // The first read is the one at the start; the second is the read-back.
        if (storageKey !== DESKTOP_ACCOUNTS_KEY || text === null || reads !== 2) {
          return text;
        }
        // The storage hands back the record with its accounts replaced by another sealed field.
        const fields: unknown = JSON.parse(text);
        if (typeof fields !== "object" || fields === null || !("alerts" in fields)) {
          throw new Error("Expected the sealed accounts record");
        }
        return JSON.stringify({ ...fields, items: fields.alerts });
      });

      await expect(unlock(entries, storage)).rejects.toMatchObject({ step: "readBack" });

      expect(entries.get(PLAIN_ACCOUNTS)).toBe(earlier.get(PLAIN_ACCOUNTS));
      expect(entries.get(PLAIN_ROOT)).toBe(earlier.get(PLAIN_ROOT));
      await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });
      await expectEarlierWalletOpens(entries);
    });
  });

  describe("a plain wallet next to a finished desktop wallet", () => {
    it("is never removed when an earlier version stored it after the conversion", async () => {
      const entries = new Map(earlier);
      await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });
      await openWithPassword(entries);
      // After a downgrade, the earlier version stored a wallet of its own, then came the upgrade.
      const other = await storeEarlierWallet({ mnemonic: false, label: "Made after a downgrade" });
      for (const plainKey of [PLAIN_ACCOUNTS, PLAIN_ROOT]) {
        entries.set(plainKey, other.get(plainKey) ?? "");
      }
      expect(readStoredDesktopWallet(syncView(entries)).kind).toBe("unfinished");

      await expect(unlock(entries)).resolves.toMatchObject({ kind: "keptBeside" });
      // Opening and writing the desktop wallet does not touch it either.
      await openWithPassword(entries);
      await expect(unlock(entries)).resolves.toMatchObject({ kind: "keptBeside" });

      expect(entries.get(PLAIN_ACCOUNTS)).toBe(other.get(PLAIN_ACCOUNTS));
      expect(entries.get(PLAIN_ROOT)).toBe(other.get(PLAIN_ROOT));
    });

    it("is never removed when it is the converted wallet stored again after the wallet was opened", async () => {
      const entries = new Map(earlier);
      await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });
      // The first write of the opened wallet drops the conversion marker.
      await openWithPassword(entries);
      entries.set(PLAIN_ACCOUNTS, earlier.get(PLAIN_ACCOUNTS) ?? "");
      entries.set(PLAIN_ROOT, earlier.get(PLAIN_ROOT) ?? "");

      await expect(unlock(entries)).resolves.toMatchObject({ kind: "keptBeside" });

      expect(entries.get(PLAIN_ACCOUNTS)).toBe(earlier.get(PLAIN_ACCOUNTS));
      expect(entries.get(PLAIN_ROOT)).toBe(earlier.get(PLAIN_ROOT));
    });

    it("is left alone when the stored wallet has another wrapped key", async () => {
      const entries = new Map(earlier);
      await expect(unlock(entries)).resolves.toMatchObject({ kind: "converted" });
      entries.set(PLAIN_ACCOUNTS, earlier.get(PLAIN_ACCOUNTS) ?? "");
      const otherWrap = { ...wrappedKey, iv: "00".repeat(12) };

      await expect(
        convertEarlierWallet(memoryStorage(entries), key, otherWrap)
      ).rejects.toBeInstanceOf(DesktopConversionError);

      expect(entries.get(PLAIN_ACCOUNTS)).toBe(earlier.get(PLAIN_ACCOUNTS));
    });
  });
});
