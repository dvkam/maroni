import { mockMnemonicAccount } from "@maroni/core";

import {
  type KeyValueStorage,
  type PersistedRecordName,
  type RecordLayout,
  SECRETS_RESTORE_WINDOW_MS,
  createPersistor,
  plainLayout,
} from "./persistor";
import { VERSION, accountsMigrations, mainStoreMigrations } from "../migrations";
import { ACCOUNTS_FIELDS_KEPT_IN_MEMORY, PERSISTED_ROOT_SLICES } from "../reducer";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { makePersistedStore, makeStore, persistStore } from "../store";

const makeStorage = (entries: Map<string, string>) => {
  const storage = {
    getItem: vi.fn(async (key: string) => Promise.resolve(entries.get(key) ?? null)),
    setItem: vi.fn(async (key: string, value: string) => {
      entries.set(key, value);
      return Promise.resolve();
    }),
    removeItem: vi.fn(async (key: string) => {
      entries.delete(key);
      return Promise.resolve();
    }),
  } satisfies KeyValueStorage;
  return storage;
};

const start = async (
  storage: KeyValueStorage,
  onRestoreError?: (error: unknown, record: PersistedRecordName) => void
) => {
  const store = makePersistedStore(storage, onRestoreError);
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

const pause = async (milliseconds: number) =>
  new Promise<void>(resolve => {
    setTimeout(resolve, milliseconds);
  });

const parseFields = (text: string | undefined): Record<string, string> => {
  const fields: unknown = JSON.parse(text ?? "{}");
  const result: Record<string, string> = {};
  if (typeof fields === "object" && fields !== null) {
    for (const [key, value] of Object.entries(fields)) {
      result[key] = String(value);
    }
  }
  return result;
};

const contact = { name: "Alice", pkh: "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h", network: "mainnet" };
const metadata = JSON.stringify({ version: VERSION, rehydrated: true });
const storedRoot = JSON.stringify({
  contacts: JSON.stringify({ [contact.pkh]: contact }),
  _persist: metadata,
});
const storedAccounts = (account: ReturnType<typeof mockMnemonicAccount>) =>
  JSON.stringify({ items: JSON.stringify([account]), _persist: metadata });

describe("createPersistor", () => {
  it("writes the layout redux-persist used", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await start(makeStorage(entries));
    const account = mockMnemonicAccount(0);

    store.dispatch(accountsActions.addAccount(account));
    store.dispatch(accountsActions.setPassword("in memory only"));
    await persistor.flush();
    persistor.pause();

    const root = parseFields(entries.get("persist:root"));
    expect(Object.keys(root).toSorted()).toEqual([
      "_persist",
      "announcement",
      "batchTemplates",
      "batches",
      "beacon",
      "contacts",
      "multisigs",
      "networks",
      "walletconnect",
    ]);
    expect(root["_persist"]).toBe(metadata);
    expect(root["contacts"]).toBe(JSON.stringify(store.getState().contacts));

    const accounts = parseFields(entries.get("persist:accounts"));
    expect(accounts["_persist"]).toBe(metadata);
    expect(accounts["items"]).toBe(JSON.stringify([account]));
    expect(accounts).not.toHaveProperty("password");
    expect(entries.get("persist:accounts")).not.toContain("in memory only");
  });

  it("reads what it wrote into a new store", async () => {
    const entries = new Map<string, string>();
    const first = await start(makeStorage(entries));
    const account = mockMnemonicAccount(0);
    first.store.dispatch(accountsActions.addAccount(account));
    first.store.dispatch(contactsActions.upsert(contact));
    await first.persistor.flush();
    first.persistor.pause();

    const next = await start(makeStorage(entries));
    next.persistor.pause();

    expect(next.persistor.getState()).toEqual({
      bootstrapped: true,
      failed: false,
      failedRecords: [],
      superseded: false,
      lostChanges: false,
    });
    expect(next.store.getState().accounts.items).toEqual([account]);
    expect(next.store.getState().accounts.password).toBe("");
    expect(next.store.getState().contacts).toEqual(first.store.getState().contacts);
  });

  it("ignores stored slices it does not persist", async () => {
    const entries = new Map([
      [
        "persist:root",
        JSON.stringify({
          session: JSON.stringify({ injected: true }),
          errors: JSON.stringify([{ description: "old error" }]),
          retired: JSON.stringify({ any: "thing" }),
          _persist: metadata,
        }),
      ],
    ]);
    const { store, persistor } = await start(makeStorage(entries));
    persistor.pause();

    expect(store.getState().errors).toEqual([]);
    expect(store.getState().session).not.toHaveProperty("injected");
    expect(store.getState()).not.toHaveProperty("retired");
  });

  it.each([
    ["text that is not JSON", "not json"],
    ['the text "undefined"', "undefined"],
    ["a field that is not serialized", JSON.stringify({ items: [], _persist: metadata })],
    ["a field that holds broken JSON", JSON.stringify({ items: "[", _persist: metadata })],
  ])("keeps a copy of stored accounts that are %s and goes on saving", async (_name, stored) => {
    const entries = new Map([
      ["persist:accounts", stored],
      ["persist:root", storedRoot],
    ]);
    const onRestoreError = vi.fn<(error: unknown, record: PersistedRecordName) => void>();
    const account = mockMnemonicAccount(0);

    const { store, persistor } = await start(makeStorage(entries), onRestoreError);
    store.dispatch(accountsActions.addAccount(account));
    await persistor.flush();
    persistor.pause();

    expect(persistor.getState()).toEqual({
      bootstrapped: true,
      failed: true,
      failedRecords: ["accounts"],
      superseded: false,
      lostChanges: false,
    });
    expect(onRestoreError).toHaveBeenCalledTimes(1);
    expect(onRestoreError).toHaveBeenCalledWith(expect.anything(), "accounts");
    expect(entries.get("persist:accounts:unreadable")).toBe(stored);
    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe(JSON.stringify([account]));
    // The other record is not affected.
    expect(store.getState().contacts).toEqual({ [contact.pkh]: contact });
  });

  it("loads the accounts when the other record cannot be read", async () => {
    const account = mockMnemonicAccount(0);
    const entries = new Map([
      ["persist:root", "undefined"],
      ["persist:accounts", storedAccounts(account)],
    ]);

    const { store, persistor } = await start(makeStorage(entries), () => {});
    await persistor.flush();
    persistor.pause();

    expect(store.getState().accounts.items).toEqual([account]);
    expect(persistor.getState().failedRecords).toEqual(["root"]);
    expect(entries.get("persist:root:unreadable")).toBe("undefined");
    expect(parseFields(entries.get("persist:root"))["_persist"]).toBe(metadata);
  });

  it("leaves a record alone when an earlier unreadable copy is already kept", async () => {
    const entries = new Map([
      ["persist:accounts", "not json"],
      ["persist:accounts:unreadable", "an older wallet"],
    ]);

    const { store, persistor } = await start(makeStorage(entries), () => {});
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    store.dispatch(contactsActions.upsert(contact));
    await persistor.flush();
    persistor.pause();

    expect(entries.get("persist:accounts")).toBe("not json");
    expect(entries.get("persist:accounts:unreadable")).toBe("an older wallet");
    expect(parseFields(entries.get("persist:root"))["contacts"]).toContain(contact.pkh);
  });

  it("leaves a record alone when the storage could not be asked for it", async () => {
    const stored = storedAccounts(mockMnemonicAccount(0));
    const entries = new Map([["persist:accounts", stored]]);
    const storage = makeStorage(entries);
    storage.getItem.mockImplementation(async (key: string) =>
      key === "persist:accounts"
        ? Promise.reject(new Error("storage is down"))
        : Promise.resolve(entries.get(key) ?? null)
    );
    const onRestoreError = vi.fn<(error: unknown) => void>();

    const { store, persistor } = await start(storage, onRestoreError);
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(1)));
    await persistor.flush();
    persistor.pause();

    expect(onRestoreError).toHaveBeenCalledTimes(1);
    expect(entries.get("persist:accounts")).toBe(stored);
    expect(entries.has("persist:accounts:unreadable")).toBe(false);
    expect(entries.has("persist:root")).toBe(true);
  });

  it("treats an empty stored value as nothing stored", async () => {
    const entries = new Map([["persist:accounts", ""]]);

    const { persistor } = await start(makeStorage(entries));
    persistor.pause();

    expect(persistor.getState()).toEqual({
      bootstrapped: true,
      failed: false,
      failedRecords: [],
      superseded: false,
      lostChanges: false,
    });
  });

  it("removes kept copies on purge and saves again afterwards", async () => {
    const entries = new Map([
      ["persist:accounts", "not json"],
      ["persist:accounts:unreadable", "an older wallet"],
    ]);
    const { store, persistor } = await start(makeStorage(entries), () => {});
    const account = mockMnemonicAccount(1);

    await persistor.purge();
    expect(Array.from(entries.keys())).toEqual([]);

    store.dispatch(accountsActions.addAccount(account));
    await persistor.flush();
    persistor.pause();

    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe(JSON.stringify([account]));
  });

  it("saves the current state when a purge fails", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const { store, persistor } = await start(storage);
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    await persistor.flush();
    storage.removeItem.mockRejectedValueOnce(new Error("storage is down"));

    store.dispatch({ type: "RESET_ALL" });
    await expect(persistor.purge()).rejects.toThrow("storage is down");
    await persistor.flush();
    persistor.pause();

    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe("[]");
  });

  it("saves a change made while a purge is waiting for a write in flight", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const { store, persistor } = await start(storage);
    await persistor.flush();
    const account = mockMnemonicAccount(1);
    const slowWrite = Promise.withResolvers<undefined>();
    storage.setItem.mockImplementationOnce(async () => slowWrite.promise);

    store.dispatch(contactsActions.upsert(contact));
    const flushing = persistor.flush();
    await pause(5);
    const purging = persistor.purge();
    store.dispatch(accountsActions.addAccount(account));
    slowWrite.resolve(undefined);
    await flushing;
    await purging;
    await persistor.flush();
    persistor.pause();

    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe(JSON.stringify([account]));
  });

  it("does not write anything before it has read", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const firstRead = Promise.withResolvers<string | null>();
    storage.getItem.mockImplementationOnce(async () => firstRead.promise);
    const store = makePersistedStore(storage);
    const persistor = persistStore(store);

    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    await persistor.flush();
    expect(storage.setItem).not.toHaveBeenCalled();

    firstRead.resolve(null);
    await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
    await persistor.flush();
    persistor.pause();

    expect(storage.setItem).toHaveBeenCalled();
  });

  it("drops a pending write when it is paused", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const { store, persistor } = await start(storage);
    await persistor.flush();
    storage.setItem.mockClear();

    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    persistor.pause();
    await persistor.flush();
    await pause(20);

    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("writes changes made while paused with the first change after it resumes", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await start(makeStorage(entries));
    const first = mockMnemonicAccount(0);
    const second = mockMnemonicAccount(1);

    await persistor.flush();
    persistor.pause();
    store.dispatch(accountsActions.addAccount(first));
    persistor.persist();
    await pause(20);
    expect(entries.get("persist:accounts") ?? "").not.toContain(first.address.pkh);

    store.dispatch(accountsActions.addAccount(second));
    await persistor.flush();
    persistor.pause();

    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe(
      JSON.stringify([first, second])
    );
  });

  it("removes both records on purge and keeps a write in flight from restoring them", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const { store, persistor } = await start(storage);
    await persistor.flush();

    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    store.dispatch(contactsActions.upsert(contact));
    const flushing = persistor.flush();
    await persistor.purge();
    await flushing;
    await pause(20);
    persistor.pause();

    expect(entries.has("persist:root")).toBe(false);
    expect(entries.has("persist:accounts")).toBe(false);
  });

  it("tells subscribers when reading has finished", async () => {
    const store = makePersistedStore(makeStorage(new Map()));
    const persistor = persistStore(store);
    const listener = vi.fn<() => void>();
    const unsubscribe = persistor.subscribe(listener);

    expect(persistor.getState().bootstrapped).toBe(false);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    expect(persistor.getState().bootstrapped).toBe(true);

    unsubscribe();
    persistor.pause();
  });
});

// Several tabs over one storage, each with the secrets of the accounts record protected.

const SECRET_FIELDS = ["seedPhrases", "secretKeys"];
const fakeSecret = (data: string) => ({ iv: "iv", salt: "salt", data });

// A synchronous storage, as localStorage is. `staleAccounts` stands for a process whose copy of
// the accounts record has not caught up with another process's write yet.
const syncStorage = (entries: Map<string, string>) => {
  const storage = {
    synchronous: true,
    staleAccounts: null as string | null,
    failWrites: false,
    getItem: (key: string) =>
      key === "persist:accounts" && storage.staleAccounts !== null
        ? storage.staleAccounts
        : (entries.get(key) ?? null),
    setItem: (key: string, value: string) => {
      if (storage.failWrites) {
        throw new Error("The quota has been exceeded.");
      }
      entries.set(key, value);
    },
    removeItem: (key: string) => {
      entries.delete(key);
    },
  };
  return storage;
};

const openedTabs: { pause: () => void }[] = [];

const startTab = async (
  entries: Map<string, string>,
  options: { now?: () => number; layout?: { root: RecordLayout; accounts: RecordLayout } } = {}
) => {
  const store = makeStore();
  const storage = syncStorage(entries);
  const persistor = createPersistor(
    {
      getState: store.getState,
      dispatch: store.dispatch,
      subscribe: listener => {
        const subscription = store.subscribe(listener);
        return () => subscription.unsubscribe();
      },
    },
    {
      storage,
      version: VERSION,
      rootSlices: PERSISTED_ROOT_SLICES,
      accountsOmit: ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
      migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
      accountsSecretFields: SECRET_FIELDS,
      now: options.now,
      layout: options.layout,
    }
  );
  openedTabs.push(persistor);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  await persistor.flush();
  return { store, persistor, storage };
};

const setSecrets = (store: ReturnType<typeof makeStore>, data: string) =>
  store.dispatch(
    accountsActions.setEncryptedSecrets({
      seedPhrases: { seed: fakeSecret(data) },
      secretKeys: {},
    })
  );

const storedSeedPhrases = (entries: Map<string, string>) =>
  parseFields(entries.get("persist:accounts"))["seedPhrases"];

// Tab B changes the secrets; tab A, whose copy lags behind, then writes the older ones back.
const changeThenStaleWrite = async (clock: { now: number }) => {
  const entries = new Map<string, string>();
  const b = await startTab(entries, { now: () => clock.now });
  setSecrets(b.store, "old");
  await b.persistor.flush();
  const a = await startTab(entries);
  const beforeChange = entries.get("persist:accounts") ?? null;

  setSecrets(b.store, "new");
  await b.persistor.flush();
  // Tab A's process has not received the change yet: it compares against the old copy.
  a.storage.staleAccounts = beforeChange;
  a.store.dispatch(accountsActions.setCurrent("tz1other"));
  await a.persistor.flush();
  a.storage.staleAccounts = null;
  expect(storedSeedPhrases(entries)).toBe(JSON.stringify({ seed: fakeSecret("old") }));
  return { entries, a, b };
};

describe("createPersistor with secrets that several tabs share", () => {
  afterEach(() => {
    openedTabs.splice(0).forEach(persistor => persistor.pause());
    vi.restoreAllMocks();
  });

  it("refuses a storage that is not synchronous", () => {
    const store = makeStore();
    expect(() =>
      createPersistor(
        { getState: store.getState, dispatch: store.dispatch, subscribe: () => () => {} },
        {
          storage: makeStorage(new Map()),
          version: VERSION,
          rootSlices: PERSISTED_ROOT_SLICES,
          accountsOmit: ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
          migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
          accountsSecretFields: SECRET_FIELDS,
        }
      )
    ).toThrow("needs a synchronous storage");
  });

  it("compares nothing while paused, and again once it resumes", async () => {
    const entries = new Map<string, string>();
    const a = await startTab(entries);
    const b = await startTab(entries);

    a.persistor.pause();
    setSecrets(b.store, "replaced");
    await b.persistor.flush();
    expect(await a.persistor.checkStoredSecrets()).toBe("unsaved");
    expect(a.persistor.getState().superseded).toBe(false);

    a.persistor.persist();
    expect(await a.persistor.checkStoredSecrets()).toBe("superseded");
  });

  it("writes again after a purge, which leaves nothing to compare with", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await startTab(entries);
    setSecrets(store, "first");
    await persistor.flush();

    await persistor.purge();
    setSecrets(store, "second");
    await persistor.flush();

    expect(persistor.getState().superseded).toBe(false);
    expect(storedSeedPhrases(entries)).toBe(JSON.stringify({ seed: fakeSecret("second") }));
    expect(await persistor.checkStoredSecrets()).toBe("saved");
  });

  it("says unsaved, not superseded, when its own write fails, and saved once it succeeds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const entries = new Map<string, string>();
    const { store, persistor, storage } = await startTab(entries);
    storage.failWrites = true;

    setSecrets(store, "new");
    await persistor.flush();
    expect(await persistor.checkStoredSecrets()).toBe("unsaved");
    expect(persistor.getState().superseded).toBe(false);

    storage.failWrites = false;
    await persistor.flush();
    expect(await persistor.checkStoredSecrets()).toBe("saved");
  });

  it("writes nothing over secrets another tab replaced while it was frozen in a write", async () => {
    const entries = new Map<string, string>();
    const frozen = Promise.withResolvers<undefined>();
    let freeze = false;
    const holdingLayout = {
      root: plainLayout.root,
      accounts: {
        ...plainLayout.accounts,
        encodeField: async (_field: string, value: unknown) => {
          if (freeze) {
            await frozen.promise;
          }
          return JSON.stringify(value);
        },
      },
    };
    const a = await startTab(entries, { layout: holdingLayout });
    const b = await startTab(entries);

    a.store.dispatch(accountsActions.setCurrent("tz1other"));
    freeze = true;
    const writing = a.persistor.flush();
    setSecrets(b.store, "changed elsewhere");
    await b.persistor.flush();
    const afterChange = entries.get("persist:accounts");
    frozen.resolve(undefined);
    await writing;

    expect(entries.get("persist:accounts")).toBe(afterChange);
    expect(a.persistor.getState()).toMatchObject({ superseded: true, lostChanges: true });
  });

  it("takes identical secrets written by another tab for its own", async () => {
    const entries = new Map<string, string>();
    const a = await startTab(entries);
    const b = await startTab(entries);

    setSecrets(a.store, "same");
    setSecrets(b.store, "same");
    await b.persistor.flush();
    await a.persistor.flush();
    a.store.dispatch(contactsActions.upsert(contact));
    await a.persistor.flush();

    expect(a.persistor.getState().superseded).toBe(false);
    expect(await a.persistor.checkStoredSecrets()).toBe("saved");
  });

  it("writes nothing at all, the root record included, once the wallet was removed elsewhere", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await startTab(entries);
    entries.clear();

    store.dispatch(contactsActions.upsert(contact));
    await persistor.flush();

    expect(Array.from(entries.keys())).toEqual([]);
    expect(persistor.getState()).toMatchObject({ superseded: true, lostChanges: true });
  });

  describe("when a tab whose copy lags behind writes back the secrets this tab replaced", () => {
    it("puts its own back within the window, and the other tab then stops", async () => {
      const clock = { now: 1_000 };
      const { entries, a, b } = await changeThenStaleWrite(clock);
      clock.now += SECRETS_RESTORE_WINDOW_MS;

      expect(await b.persistor.checkStoredSecrets()).toBe("unsaved");
      await b.persistor.flush();

      expect(storedSeedPhrases(entries)).toBe(JSON.stringify({ seed: fakeSecret("new") }));
      expect(await b.persistor.checkStoredSecrets()).toBe("saved");
      expect(b.persistor.getState().superseded).toBe(false);
      expect(await a.persistor.checkStoredSecrets()).toBe("superseded");
    });

    it("takes it for another tab's change after the window", async () => {
      const clock = { now: 1_000 };
      const { entries, b } = await changeThenStaleWrite(clock);
      clock.now += SECRETS_RESTORE_WINDOW_MS + 1;

      expect(await b.persistor.checkStoredSecrets()).toBe("superseded");
      expect(storedSeedPhrases(entries)).toBe(JSON.stringify({ seed: fakeSecret("old") }));
    });
  });
});

describe("required account saves", () => {
  it("rejects account write failures and saves the same account on retry", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const original = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation(async (key, value) => {
      if (key === "persist:accounts") {
        throw new DOMException("Full", "QuotaExceededError");
      }
      return original(key, value);
    });
    const { store, persistor } = await start(storage);
    const account = mockMnemonicAccount(0);
    store.dispatch(accountsActions.addAccount(account));
    await expect(persistor.flush({ requireAccounts: true })).rejects.toThrow(
      "The account could not be saved."
    );
    expect(entries.has("persist:accounts")).toBe(false);
    storage.setItem.mockImplementation(original);
    await persistor.flush({ requireAccounts: true });
    persistor.pause();
    const restored = await start(makeStorage(entries));
    restored.persistor.pause();
    expect(restored.store.getState().accounts.items).toEqual([account]);
  });

  it("retries a silent dropped write and ignores unrelated root write failures", async () => {
    const entries = new Map<string, string>();
    const storage = makeStorage(entries);
    const original = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation(async () => {});
    const { store, persistor } = await start(storage);
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    await expect(persistor.flush({ requireAccounts: true })).rejects.toThrow(
      "The account could not be saved."
    );
    storage.setItem.mockImplementation(async (key, value) => {
      if (key === "persist:root") {
        throw new Error("Root unavailable");
      }
      return original(key, value);
    });
    await persistor.flush({ requireAccounts: true });
    persistor.pause();
    expect(parseFields(entries.get("persist:accounts"))["items"]).toBe(
      JSON.stringify(store.getState().accounts.items)
    );
  });

  it("rejects a paused account save without writing", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await start(makeStorage(entries));
    persistor.pause();
    const before = [...entries];
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    await expect(persistor.flush({ requireAccounts: true })).rejects.toThrow(
      "The account could not be saved."
    );
    expect([...entries]).toEqual(before);
  });
});
