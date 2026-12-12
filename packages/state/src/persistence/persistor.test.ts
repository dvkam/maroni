import { mockMnemonicAccount } from "@maroni/core";

import { type KeyValueStorage } from "./persistor";
import { VERSION } from "../migrations";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { makePersistedStore, persistStore } from "../store";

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

const start = async (storage: KeyValueStorage, onRestoreError?: (error: unknown) => void) => {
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
      superseded: false,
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
    const onRestoreError = vi.fn<(error: unknown) => void>();
    const account = mockMnemonicAccount(0);

    const { store, persistor } = await start(makeStorage(entries), onRestoreError);
    store.dispatch(accountsActions.addAccount(account));
    await persistor.flush();
    persistor.pause();

    expect(persistor.getState()).toEqual({ bootstrapped: true, failed: true, superseded: false });
    expect(onRestoreError).toHaveBeenCalledTimes(1);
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

    expect(persistor.getState()).toEqual({ bootstrapped: true, failed: false, superseded: false });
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
