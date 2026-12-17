import { mockLedgerAccount, mockMnemonicAccount } from "@maroni/core";
import {
  DECRYPTION_ERROR,
  type EncryptedData,
  WrongPasswordError,
  decrypt,
  encrypt,
} from "@maroni/crypto";
import {
  type AsyncQueryStorage,
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  accountsActions,
  contactsActions,
  createMemoryQueryStorage,
  makePersistedStore,
  makeQueryClient,
  makeStore,
  persistStore,
  queryKeys,
  readStoredDesktopWallet,
  unwrapStorageKey,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { restorePlainBackup, restoreSealedWallet } from "./restore";
import { LOCK_REASON_KEY, type VaultDependencies, type VaultStorage, createVault } from "./vault";

// Every wrap, unwrap and secret derives a key in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 60_000 });

const PASSWORD = "Wallet password 42!";
const FINGERPRINT = "5fd091e1";
const MNEMONIC_ACCOUNT = mockMnemonicAccount(0, {
  seedFingerPrint: FINGERPRINT,
  label: "Savings of Alice",
});
const LEDGER_ACCOUNT = mockLedgerAccount(1, "Ledger of Alice");
const CONTACT = {
  name: "Bob the contact",
  pkh: mockLedgerAccount(5).address.pkh,
  network: undefined,
};

let secret: EncryptedData;
beforeAll(async () => {
  secret = await encrypt("a seed phrase", PASSWORD);
});

type Operation = "getItem" | "setItem" | "removeItem";

/** A synchronous storage over a map, as localStorage is, that can be made to fail. */
const memoryStorage = (entries = new Map<string, string>()) => {
  const failures: ((operation: Operation, key: string) => Error | undefined)[] = [];
  const check = (operation: Operation, key: string) => {
    for (const failure of failures) {
      const error = failure(operation, key);
      if (error !== undefined) {
        throw error;
      }
    }
  };
  const storage: VaultStorage = {
    getItem: key => {
      check("getItem", key);
      return entries.get(key) ?? null;
    },
    setItem: (key, value) => {
      check("setItem", key);
      entries.set(key, value);
    },
    removeItem: key => {
      check("removeItem", key);
      entries.delete(key);
    },
  };
  return { entries, storage, failures };
};

const quotaError = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");

/** A vault over storage of its own, with what it reports and whether it reloaded. */
const makeVault = ({
  entries = new Map<string, string>(),
  session = new Map<string, string>(),
  queryStorage = createMemoryQueryStorage(),
  queryCacheWaitMs,
}: {
  entries?: Map<string, string>;
  session?: Map<string, string>;
  queryStorage?: AsyncQueryStorage;
  queryCacheWaitMs?: number;
} = {}) => {
  const local = memoryStorage(entries);
  const sessionStorage = memoryStorage(session);
  const store = makeStore();
  const queryClient = makeQueryClient();
  const reports: string[] = [];
  const reload = vi.fn();
  const dependencies: VaultDependencies = {
    store,
    queryClient,
    storage: local.storage,
    session: sessionStorage.storage,
    queryStorage: () => queryStorage,
    reload,
    report: message => {
      reports.push(message);
    },
    ...(queryCacheWaitMs === undefined ? {} : { queryCacheWaitMs }),
  };
  return {
    vault: createVault(dependencies),
    store,
    queryClient,
    queryStorage,
    reports,
    reload,
    ...local,
    session,
    sessionFailures: sessionStorage.failures,
  };
};

// A wallet an earlier version stored: plain records under `persist:*`.
const storeEarlierWallet = async ({ mnemonic }: { mnemonic: boolean }) => {
  const entries = new Map<string, string>();
  const store = makePersistedStore({
    getItem: key => Promise.resolve(entries.get(key) ?? null),
    setItem: (key, value) => {
      entries.set(key, value);
      return Promise.resolve();
    },
    removeItem: key => {
      entries.delete(key);
      return Promise.resolve();
    },
  });
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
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
  store.dispatch(contactsActions.upsert(CONTACT));
  await persistor.flush();
  persistor.pause();
  return entries;
};

// A wallet this version stored, by setting one up through a vault.
const storeDesktopWallet = async () => {
  const setUp = makeVault();
  await setUp.vault.create(PASSWORD);
  setUp.store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  setUp.store.dispatch(contactsActions.upsert(CONTACT));
  await vi.waitFor(() => expect(setUp.vault.getState()).toEqual({ status: "open" }));
  await setUp.vault.flush();
  return setUp.entries;
};

/** Every value storage holds, joined, to look for what must not be there. */
const everything = (...stores: Map<string, string>[]) =>
  stores.flatMap(store => [...store.entries()].map(([key, value]) => `${key}=${value}`)).join("\n");

/** The stored accounts record's fields, as stored. */
const accountsFields = (entries: Map<string, string>): Record<string, string> => {
  const parsed: unknown = JSON.parse(entries.get(DESKTOP_ACCOUNTS_KEY) ?? "{}");
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Expected the stored accounts record");
  }
  return Object.fromEntries(Object.entries(parsed).map(([field, value]) => [field, String(value)]));
};

const storedKey = async (entries: Map<string, string>) => {
  const found = readStoredDesktopWallet({ getItem: key => entries.get(key) ?? null });
  if (found.kind !== "locked" && found.kind !== "unfinished") {
    throw new Error(`Expected a stored wallet, found ${found.kind}`);
  }
  return unwrapStorageKey(found.wrappedKey, PASSWORD);
};

describe("the vault of a new wallet", () => {
  it("is empty, stores nothing until the first account, then stores the wallet encrypted", async () => {
    const { vault, store, entries } = makeVault();
    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: false });

    await vault.create(PASSWORD);

    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: true });
    // The password did not go into the store: the onboarding form keeps the same mode.
    expect(store.getState().accounts.storageKey).toBeUndefined();
    expect(entries.size).toBe(0);

    store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
    await vi.waitFor(() => expect(vault.getState()).toEqual({ status: "open" }));
    await vault.flush();

    // The first account survived the persistence that started with it, and is stored.
    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(store.getState().accounts.storageKey).toBeDefined();
    expect([...entries.keys()].toSorted()).toEqual([DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY]);
    expect(everything(entries)).not.toContain(LEDGER_ACCOUNT.label);
    expect(readStoredDesktopWallet({ getItem: key => entries.get(key) ?? null }).kind).toBe(
      "locked"
    );
  });

  it("keeps the first account through the hydration of what earlier records were left", async () => {
    // Left behind: a desktop root record whose key is gone, and an earlier version's settings
    // without any account, which a new wallet does not read.
    const strayRoot = JSON.stringify({ contacts: "sealed with a key that is gone" });
    const plainRoot = JSON.stringify({ contacts: JSON.stringify({ [CONTACT.pkh]: CONTACT }) });
    const entries = new Map([
      [DESKTOP_ROOT_KEY, strayRoot],
      ["persist:root", plainRoot],
    ]);
    const { vault, store } = makeVault({ entries });
    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: false });

    await vault.create(PASSWORD);
    store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
    await vi.waitFor(() => expect(vault.getState()).toEqual({ status: "open" }));
    await vault.flush();

    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(entries.get(`${DESKTOP_ROOT_KEY}:unreadable`)).toBe(strayRoot);
    expect(entries.get("persist:root")).toBe(plainRoot);
    const next = makeVault({ entries });
    await next.vault.unlock(PASSWORD);
    expect(next.store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
  });

  it("leaves nothing in storage when onboarding is abandoned after the password", async () => {
    const { vault, entries, session } = makeVault();

    await vault.create(PASSWORD);

    expect(entries.size).toBe(0);
    expect(session.size).toBe(0);
  });
});

describe("opening a stored wallet", () => {
  it("stays locked on a wrong password, and writes nothing", async () => {
    const entries = await storeDesktopWallet();
    const before = new Map(entries);
    const { vault, store } = makeVault({ entries });
    expect(vault.getState()).toEqual({ status: "locked", notice: null });

    await expect(vault.unlock("not the password")).rejects.toBeInstanceOf(WrongPasswordError);

    expect(vault.getState()).toEqual({ status: "locked", notice: null });
    expect(store.getState().accounts.items).toEqual([]);
    expect(entries).toEqual(before);
  });

  it("opens with the password, with the wrapped key in the store before anything is written", async () => {
    const entries = await storeDesktopWallet();
    const { vault, store, failures } = makeVault({ entries });
    // At each read of the accounts record: whether the store already holds a wrapped key. The
    // last read is the persistor's, before it hydrates anything: only the vault's own dispatch
    // can have put the key into the store by then.
    const keyInStoreAtRead: boolean[] = [];
    failures.push((operation, key) => {
      if (operation === "getItem" && key === DESKTOP_ACCOUNTS_KEY) {
        keyInStoreAtRead.push(store.getState().accounts.storageKey !== undefined);
      }
      return undefined;
    });

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(store.getState().contacts).toEqual({ [CONTACT.pkh]: CONTACT });
    // The vault read storage without the key, then the persistor read it with the key in place.
    expect(keyInStoreAtRead[0]).toBe(false);
    expect(keyInStoreAtRead.at(-1)).toBe(true);
    expect(keyInStoreAtRead).toHaveLength(3);
  });

  it("keeps the key out of localStorage, sessionStorage and the query cache, after unlock and writes", async () => {
    const entries = await storeDesktopWallet();
    const { vault, store, queryClient, queryStorage, session } = makeVault({ entries });
    await vault.unlock(PASSWORD);
    store.dispatch(contactsActions.upsert({ ...CONTACT, name: "Renamed contact" }));
    queryClient.setQueryData(queryKeys.accountStates(MAINNET), { [LEDGER_ACCOUNT.address.pkh]: 1 });

    await vault.lock("restored");

    const key = await storedKey(entries);
    const cache = await queryStorage.getItem("maroni:tanstack-query-cache:v1");
    expect(cache).not.toBeNull();
    expect(cache).not.toContain(LEDGER_ACCOUNT.address.pkh);
    const stored = `${everything(entries, session)}\n${cache ?? ""}`;
    expect(stored).not.toContain(key);
    expect(stored).not.toContain("Renamed contact");
    expect(stored).not.toContain(PASSWORD);
  });

  it("does not open, and writes nothing, when the accounts record cannot be read", async () => {
    const entries = await storeDesktopWallet();
    // One sealed field in the place of another: it does not open under that name.
    const fields = accountsFields(entries);
    entries.set(DESKTOP_ACCOUNTS_KEY, JSON.stringify({ ...fields, items: fields["alerts"] }));
    const before = new Map(entries);
    const { vault, store } = makeVault({ entries });

    await vault.unlock(PASSWORD);
    store.dispatch(contactsActions.upsert({ ...CONTACT, name: "A change after the failure" }));
    await vault.flush();

    expect(vault.getState()).toEqual({ status: "failed", reason: "unreadableRecord" });
    expect(entries).toEqual(before);
  });

  it("opens when only the root record cannot be read, and reports it", async () => {
    const entries = await storeDesktopWallet();
    entries.set(DESKTOP_ROOT_KEY, JSON.stringify({ contacts: "damaged" }));
    const { vault, store, reports } = makeVault({ entries });

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(reports).toContain("The stored root record could not be read.");
  });

  it("finds a stored wallet without a usable wrapped key unreadable", () => {
    const { vault } = makeVault({
      entries: new Map([[DESKTOP_ACCOUNTS_KEY, JSON.stringify({ items: "sealed" })]]),
    });

    expect(vault.getState()).toEqual({ status: "unreadable" });
  });

  it.each([
    ["restored", "restored"],
    ["idle", "idle"],
    ["system", "system"],
    // A lock by the person, or a reason this version does not know, says nothing.
    ["manual", null],
    ["something else", null],
  ] as const)("after a lock for %s, says so once", async (reason, notice) => {
    const entries = await storeDesktopWallet();
    const session = new Map([[LOCK_REASON_KEY, reason]]);

    expect(makeVault({ entries, session }).vault.getState()).toEqual({
      status: "locked",
      notice,
    });
    expect(session.size).toBe(0);
    expect(makeVault({ entries, session }).vault.getState()).toEqual({
      status: "locked",
      notice: null,
    });
  });

  it("locks by writing what is pending, keeping the reason and reloading", async () => {
    const entries = await storeDesktopWallet();
    const { vault, store, reload, session } = makeVault({ entries });
    await vault.unlock(PASSWORD);
    store.dispatch(accountsActions.setCurrent(LEDGER_ACCOUNT.address.pkh));

    await vault.lock("restored");

    expect(reload).toHaveBeenCalledTimes(1);
    expect(session.get(LOCK_REASON_KEY)).toBe("restored");
    const next = makeVault({ entries, session });
    await next.vault.unlock(PASSWORD);
    expect(next.store.getState().accounts.current).toBe(LEDGER_ACCOUNT.address.pkh);
  });
});

describe("locking an open wallet", () => {
  it.each(["encrypted", "plain"] as const)(
    "still saves and locks when reading the old wallet fails during %s restore",
    async format => {
      const entries = await storeDesktopWallet();
      const { vault, store, storage, failures, reload } = makeVault({ entries });
      await vault.unlock(PASSWORD);
      await vault.flush();
      const before = new Map(entries);
      const error = new Error("Cannot read settings");
      failures.push((operation, key) =>
        operation === "getItem" && key === DESKTOP_ROOT_KEY ? error : undefined
      );

      const restore =
        format === "encrypted"
          ? restoreSealedWallet(
              { [DESKTOP_ACCOUNTS_KEY]: "replacement", [DESKTOP_ROOT_KEY]: null },
              vault,
              storage
            )
          : restorePlainBackup({ "persist:accounts": "replacement" }, vault, storage, reload);
      await expect(restore).rejects.toBe(error);
      expect(entries).toEqual(before);
      expect(reload).not.toHaveBeenCalled();
      expect(vault.isPaused()).toBe(false);

      failures.length = 0;
      store.dispatch(contactsActions.remove(CONTACT.pkh));
      await vault.lock("manual");
      expect(reload).toHaveBeenCalledTimes(1);
      const next = makeVault({ entries });
      await next.vault.unlock(PASSWORD);
      expect(next.vault.getState()).toEqual({ status: "open" });
      expect(next.store.getState().contacts).toEqual({});
    }
  );

  it("can retry locking the original wallet after a restored wallet fails to reload", async () => {
    const entries = await storeDesktopWallet();
    const { vault, storage, reload, session } = makeVault({ entries });
    await vault.unlock(PASSWORD);
    await vault.flush();
    const before = new Map(entries);
    reload.mockImplementationOnce(() => {
      throw new Error("Cannot reload");
    });

    await expect(
      restoreSealedWallet(
        { [DESKTOP_ACCOUNTS_KEY]: "replacement", [DESKTOP_ROOT_KEY]: null },
        vault,
        storage
      )
    ).rejects.toThrow("Cannot reload");
    expect(entries).toEqual(before);
    expect(vault.isPaused()).toBe(false);
    expect(vault.isLocking()).toBe(false);
    expect(session.has(LOCK_REASON_KEY)).toBe(false);
    await vault.lock("manual");
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it.each(["manual", "idle", "system"] as const)(
    "locks for %s once: writes what is pending, keeps the reason, reloads",
    async reason => {
      const entries = await storeDesktopWallet();
      const { vault, store, reload, session } = makeVault({ entries });
      await vault.unlock(PASSWORD);
      const notified = vi.fn();
      vault.subscribe(notified);
      store.dispatch(contactsActions.remove(CONTACT.pkh));

      const locking = vault.lock(reason);
      expect(vault.isLocking()).toBe(true);
      expect(notified).toHaveBeenCalled();
      // A second request while the first is under way, whatever its reason, adds nothing.
      const again = vault.lock("idle");
      await Promise.all([locking, again]);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(session.get(LOCK_REASON_KEY)).toBe(reason);
      const next = makeVault({ entries, session });
      expect(next.vault.getState()).toEqual({
        status: "locked",
        notice: reason === "manual" ? null : reason,
      });
      await next.vault.unlock(PASSWORD);
      expect(next.store.getState().contacts).toEqual({});
    }
  );

  it.each(["manual", "idle", "system"] as const)(
    "does nothing for %s while a wallet is set up or the lock screen shows",
    async reason => {
      const empty = makeVault();
      const chosen = makeVault();
      await chosen.vault.create(PASSWORD);
      const locked = makeVault({ entries: await storeDesktopWallet() });

      for (const { vault, reload, session } of [empty, chosen, locked]) {
        await vault.lock(reason);

        expect(vault.isLocking()).toBe(false);
        expect(reload).not.toHaveBeenCalled();
        expect(session.size).toBe(0);
      }
      expect(locked.vault.getState()).toEqual({ status: "locked", notice: null });
    }
  );

  it("while storage is paused, ignores every lock but a restore's, and tells its listeners", async () => {
    const entries = await storeDesktopWallet();
    const { vault, reload, session } = makeVault({ entries });
    await vault.unlock(PASSWORD);
    const notified = vi.fn();
    vault.subscribe(notified);

    vault.pause();
    expect(vault.isPaused()).toBe(true);
    expect(notified).toHaveBeenCalledTimes(1);
    for (const reason of ["manual", "idle", "system"] as const) {
      await vault.lock(reason);
    }
    expect(vault.isLocking()).toBe(false);
    expect(reload).not.toHaveBeenCalled();

    await vault.lock("restored");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(session.get(LOCK_REASON_KEY)).toBe("restored");
  });

  it("locks again once storage is resumed", async () => {
    const { vault, reload, session } = makeVault({ entries: await storeDesktopWallet() });
    await vault.unlock(PASSWORD);
    const notified = vi.fn();
    vault.subscribe(notified);

    vault.pause();
    vault.resume();
    expect(vault.isPaused()).toBe(false);
    expect(notified).toHaveBeenCalledTimes(2);
    await vault.lock("idle");

    expect(reload).toHaveBeenCalledTimes(1);
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });

  it("keeps a restore's reason when the restore comes while another lock is under way", async () => {
    const { vault, reload, session } = makeVault({ entries: await storeDesktopWallet() });
    await vault.unlock(PASSWORD);

    const idle = vault.lock("idle");
    const restored = vault.lock("restored");
    await Promise.all([idle, restored]);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(session.get(LOCK_REASON_KEY)).toBe("restored");
  });
});

describe("an earlier version's wallet", () => {
  it("is converted with its password at the first unlock, and opens", async () => {
    const entries = await storeEarlierWallet({ mnemonic: true });
    const { vault, store } = makeVault({ entries });
    expect(vault.getState()).toEqual({ status: "earlier", hasPassword: true });

    await expect(vault.unlock("not the password")).rejects.toBeInstanceOf(WrongPasswordError);
    expect(entries.has("persist:accounts")).toBe(true);
    expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(false);

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
    expect(await decrypt(store.getState().accounts.seedPhrases[FINGERPRINT]!, PASSWORD)).toBe(
      "a seed phrase"
    );
    expect(entries.has("persist:accounts")).toBe(false);
    expect(entries.has("persist:root")).toBe(false);
    expect(everything(entries)).not.toContain(CONTACT.name);
  });

  it("without a password, is converted under the one chosen", async () => {
    const entries = await storeEarlierWallet({ mnemonic: false });
    const { vault, store } = makeVault({ entries });
    expect(vault.getState()).toEqual({ status: "earlier", hasPassword: false });

    await vault.create(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(await storedKey(entries)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("stays as it is after a failed conversion, and converts when tried again", async () => {
    const entries = await storeEarlierWallet({ mnemonic: true });
    const before = new Map(entries);
    const { vault, failures, reports } = makeVault({ entries });
    failures.push((operation, key) =>
      operation === "setItem" && key === DESKTOP_ACCOUNTS_KEY ? new Error("disk error") : undefined
    );

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({
      status: "failed",
      reason: "conversion",
      form: "unlock",
      encrypting: true,
    });
    expect(entries).toEqual(before);
    expect(reports).toContain("The wallet could not be encrypted. Nothing was removed.");

    failures.length = 0;
    await vault.unlock(PASSWORD);
    expect(vault.getState()).toEqual({ status: "open" });
    expect(entries.has("persist:accounts")).toBe(false);
  });

  it("surfaces a full storage during the conversion as failed, with nothing removed", async () => {
    const entries = await storeEarlierWallet({ mnemonic: true });
    const before = new Map(entries);
    const { vault, failures } = makeVault({ entries });
    failures.push((operation, key) =>
      operation === "setItem" && key === DESKTOP_ROOT_KEY ? quotaError() : undefined
    );

    await vault.unlock(PASSWORD);

    // The accounts record was written before the root, so the next try unlocks it: same form.
    expect(vault.getState()).toEqual({
      status: "failed",
      reason: "storage",
      form: "unlock",
      encrypting: true,
    });
    expect(entries.get("persist:accounts")).toBe(before.get("persist:accounts"));
    expect(entries.get("persist:root")).toBe(before.get("persist:root"));

    failures.length = 0;
    await vault.unlock(PASSWORD);
    expect(vault.getState()).toEqual({ status: "open" });
    expect(entries.has("persist:root")).toBe(false);
  });

  it("finishes a conversion that stopped, at the next unlock, without asking anything more", async () => {
    const entries = await storeEarlierWallet({ mnemonic: true });
    const stopped = makeVault({ entries });
    stopped.failures.push((operation, key) =>
      operation === "removeItem" && key === "persist:accounts" ? new Error("closed") : undefined
    );
    await stopped.vault.unlock(PASSWORD);
    expect(readStoredDesktopWallet({ getItem: key => entries.get(key) ?? null }).kind).toBe(
      "unfinished"
    );

    const { vault, store } = makeVault({ entries });
    expect(vault.getState()).toEqual({ status: "locked", notice: null });
    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([MNEMONIC_ACCOUNT, LEDGER_ACCOUNT]);
    expect(entries.has("persist:accounts")).toBe(false);
  });

  it("opens a stored wallet next to a plain one it was not converted from, and leaves that one", async () => {
    const entries = await storeDesktopWallet();
    const plain = await storeEarlierWallet({ mnemonic: false });
    for (const [key, value] of plain) {
      entries.set(key, value);
    }
    const { vault, reports } = makeVault({ entries });

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(entries.get("persist:accounts")).toBe(plain.get("persist:accounts"));
    expect(entries.get("persist:root")).toBe(plain.get("persist:root"));
    expect(reports).toContain(
      "A wallet saved by an earlier version of Maroni is stored next to this one. It was left as it is."
    );
  });
});

describe("changing the password", () => {
  const NEW_PASSWORD = "Another password 43!";

  const openWallet = async () => {
    const entries = await storeDesktopWallet();
    const opened = makeVault({ entries });
    await opened.vault.unlock(PASSWORD);
    // The write that follows the read is done before a test makes storage fail.
    await opened.vault.flush();
    return opened;
  };

  const storedWrap = (entries: Map<string, string>) => {
    const fields = accountsFields(entries);
    return fields["storageKey"];
  };

  it("succeeds once storage holds the new wrap, which opens with the new password", async () => {
    const { vault, entries } = await openWallet();
    const key = await storedKey(entries);

    await expect(vault.changePassword(PASSWORD, NEW_PASSWORD)).resolves.toBe("changed");

    const found = readStoredDesktopWallet({ getItem: stored => entries.get(stored) ?? null });
    if (found.kind !== "locked") {
      throw new Error("Expected a locked wallet");
    }
    await expect(unwrapStorageKey(found.wrappedKey, NEW_PASSWORD)).resolves.toBe(key);
    await expect(unwrapStorageKey(found.wrappedKey, PASSWORD)).rejects.toThrow(DECRYPTION_ERROR);
  });

  it("keeps the old password, in the store and in storage, when storage takes nothing", async () => {
    const { vault, store, entries, failures } = await openWallet();
    const before = storedWrap(entries);
    const wrapBefore = store.getState().accounts.storageKey;
    failures.push((operation, key) =>
      operation === "setItem" && key === DESKTOP_ACCOUNTS_KEY ? quotaError() : undefined
    );

    await expect(vault.changePassword(PASSWORD, NEW_PASSWORD)).rejects.toThrow(
      "The new password could not be saved. Your password has not changed."
    );

    expect(storedWrap(entries)).toBe(before);
    expect(store.getState().accounts.storageKey).toEqual(wrapBefore);
    failures.length = 0;
    const next = makeVault({ entries });
    await next.vault.unlock(PASSWORD);
    expect(next.vault.getState()).toEqual({ status: "open" });
  });

  it("says the new password is in effect when storage kept it after the change failed", async () => {
    const { vault, store, entries, failures } = await openWallet();
    let accountsReads = 0;
    let accountsWrites = 0;
    failures.push((operation, key) => {
      if (key !== DESKTOP_ACCOUNTS_KEY) {
        return undefined;
      }
      // The read-back of the new copy fails; the write that would put the old one back too.
      if (operation === "getItem" && (accountsReads += 1) === 1) {
        return new Error("could not read");
      }
      if (operation === "setItem" && (accountsWrites += 1) > 1) {
        return quotaError();
      }
      return undefined;
    });

    await expect(vault.changePassword(PASSWORD, NEW_PASSWORD)).resolves.toBe("newInEffect");

    failures.length = 0;
    const wrap = store.getState().accounts.storageKey;
    expect(JSON.parse(storedWrap(entries) ?? "null")).toEqual(wrap);
    const next = makeVault({ entries });
    await expect(next.vault.unlock(PASSWORD)).rejects.toBeInstanceOf(WrongPasswordError);
    await next.vault.unlock(NEW_PASSWORD);
    expect(next.vault.getState()).toEqual({ status: "open" });
  });

  it("names both passwords when it cannot tell which one storage holds", async () => {
    const { vault, failures } = await openWallet();
    failures.push((operation, key) =>
      operation === "getItem" && key === DESKTOP_ACCOUNTS_KEY
        ? new Error("could not read")
        : undefined
    );

    await expect(vault.changePassword(PASSWORD, NEW_PASSWORD)).rejects.toThrow(
      "Maroni could not tell which password is saved. Try your current password first, and your new one if it is refused."
    );
  });

  it("changes nothing on a wrong current password", async () => {
    const { vault, entries } = await openWallet();
    const before = storedWrap(entries);

    await expect(vault.changePassword("not the password", NEW_PASSWORD)).rejects.toBeInstanceOf(
      WrongPasswordError
    );

    expect(storedWrap(entries)).toBe(before);
  });
});

describe("storage that cannot be read", () => {
  it("is a failed state with nothing to try again with but a reload", () => {
    const { vault, failures } = makeVault();
    failures.push(() => new Error("storage is down"));

    expect(vault.getState()).toEqual({
      status: "failed",
      reason: "storage",
      form: null,
      encrypting: false,
    });
  });
});

describe("what must not hold up the vault", () => {
  it("reloads after a restore even when the reason cannot be kept", async () => {
    const { vault, reload, sessionFailures, reports } = makeVault();
    sessionFailures.push(operation =>
      operation === "setItem" ? new Error("sessionStorage refused the write") : undefined
    );

    await vault.lock("restored");

    expect(reload).toHaveBeenCalledTimes(1);
    expect(reports).toContain("The reason for locking could not be kept.");
  });

  it("opens without the cached balances when the cache does not answer", async () => {
    const entries = await storeDesktopWallet();
    // An IndexedDB that never answers.
    const stalled: AsyncQueryStorage = {
      getItem: () => new Promise<string | null>(() => {}),
      setItem: () => Promise.resolve(),
      removeItem: () => Promise.resolve(),
    };
    const { vault, store, reports } = makeVault({
      entries,
      queryStorage: stalled,
      queryCacheWaitMs: 50,
    });

    await vault.unlock(PASSWORD);

    expect(vault.getState()).toEqual({ status: "open" });
    expect(store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
    expect(reports).toContain("The cached balances and history were not read in time.");
  });
});

describe("confirming account saves", () => {
  it("keeps a failed first account in setup and saves it on retry", async () => {
    const { vault, store, failures, entries } = makeVault();
    failures.push((operation, key) =>
      operation === "setItem" && key === DESKTOP_ACCOUNTS_KEY ? quotaError() : undefined
    );
    await vault.create(PASSWORD);
    store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
    await expect(vault.confirmAccountSave()).rejects.toThrow("The account could not be saved.");
    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: true });
    expect(vault.mayRetryAccountSave()).toBe(true);
    expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(false);
    failures.length = 0;
    await vault.confirmAccountSave();
    expect(vault.getState()).toEqual({ status: "open" });
    const reopened = makeVault({ entries });
    await reopened.vault.unlock(PASSWORD);
    expect(reopened.store.getState().accounts.items).toEqual([LEDGER_ACCOUNT]);
  });

  it("rejects an additional account that failed to save, then restores both after retry", async () => {
    const entries = await storeDesktopWallet();
    const { vault, store, failures } = makeVault({ entries });
    await vault.unlock(PASSWORD);
    failures.push((operation, key) =>
      operation === "setItem" && key === DESKTOP_ACCOUNTS_KEY ? quotaError() : undefined
    );
    const second = mockLedgerAccount(2);
    store.dispatch(accountsActions.addAccount(second));
    await expect(vault.confirmAccountSave()).rejects.toThrow("The account could not be saved.");
    failures.length = 0;
    await vault.confirmAccountSave();
    const reopened = makeVault({ entries });
    await reopened.vault.unlock(PASSWORD);
    expect(reopened.store.getState().accounts.items).toEqual([LEDGER_ACCOUNT, second]);
  });

  it("offers no retry once the first account's opening has failed for good", async () => {
    const { vault, store, failures } = makeVault();
    await vault.create(PASSWORD);
    failures.push((operation, key) =>
      operation === "getItem" && key === DESKTOP_ACCOUNTS_KEY
        ? new Error("The storage did not answer.")
        : undefined
    );
    store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
    await expect(vault.confirmAccountSave()).rejects.toThrow("The new wallet could not be opened.");
    expect(vault.getState()).toMatchObject({ status: "failed" });
    expect(vault.mayRetryAccountSave()).toBe(false);
    // A retry would only await the same failed opening.
    await expect(vault.confirmAccountSave()).rejects.toThrow("The new wallet could not be opened.");
  });
});

it("still locks and drops a first account whose storage writes failed", async () => {
  const { vault, store, failures, reload } = makeVault();
  failures.push((operation, key) =>
    operation === "setItem" && key === DESKTOP_ACCOUNTS_KEY ? quotaError() : undefined
  );
  await vault.create(PASSWORD);
  store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  await expect(vault.confirmAccountSave()).rejects.toThrow("The account could not be saved.");
  await vault.lock("manual");
  expect(reload).toHaveBeenCalledTimes(1);
});
