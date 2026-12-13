import { mockMnemonicAccount } from "@maroni/core";
import { CustomError, type ErrorContext, getErrorContext } from "@maroni/utils";

import { VERSION } from "./migrations";
import { type KeyValueStorage as WebStorage, plainLayout } from "./persistence/persistor";
import { webLayout } from "./persistence/webLayout";
import { accountsSlice } from "./slices/accounts/accounts";
import { errorsActions } from "./slices/errors";
import { initializePersistence, makePersistedStore, makeStore, persistStore } from "./store";

const makeStorage = (entries: Map<string, string>): WebStorage => ({
  getItem: async (key: string) => Promise.resolve(entries.get(key) ?? null),
  setItem: async (key: string, value: string) => {
    entries.set(key, value);
    return Promise.resolve();
  },
  removeItem: async (key: string) => {
    entries.delete(key);
    return Promise.resolve();
  },
});

test("reloads saved accounts after persistence is initialized on an existing store", async () => {
  const storage = makeStorage(new Map());
  const getItem = vi.spyOn(storage, "getItem");
  const account = mockMnemonicAccount(0);
  const password = "test password";
  const firstStore = makeStore();
  const { persistor: firstPersistor } = initializePersistence(firstStore, password, storage);
  await vi.waitFor(() => expect(firstPersistor.getState().bootstrapped).toBe(true));
  firstStore.dispatch(accountsSlice.actions.addAccount(account));
  await firstPersistor.flush();
  firstPersistor.pause();
  getItem.mockClear();

  const nextStore = makeStore();
  const { persistor: nextPersistor } = initializePersistence(nextStore, password, storage);
  await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
  expect(getItem).toHaveBeenCalledWith("maroni:persist:v1:root");
  expect(getItem).toHaveBeenCalledWith("maroni:persist:v1:accounts");
  expect(nextStore.getState().accounts.items).toEqual([account]);
  nextPersistor.pause();
});

const startPersistedStore = async (storage: WebStorage) => {
  const store = makePersistedStore(storage);
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

describe("RESET_ALL on a persisted store", () => {
  test.each([
    { name: "and a purge (mobile logout)", purge: true },
    { name: "alone", purge: false },
  ])("keeps persisting accounts added after a reset $name", async ({ purge }) => {
    const storage = makeStorage(new Map());
    const removed = mockMnemonicAccount(0);
    const imported = mockMnemonicAccount(1);
    const first = await startPersistedStore(storage);
    first.store.dispatch(accountsSlice.actions.addAccount(removed));
    await first.persistor.flush();

    first.store.dispatch({ type: "RESET_ALL" });
    if (purge) {
      await first.persistor.purge();
    }
    first.store.dispatch(accountsSlice.actions.addAccount(imported));
    await first.persistor.flush();
    first.persistor.pause();

    const next = await startPersistedStore(storage);
    try {
      expect(next.store.getState().accounts.items).toEqual([imported]);
    } finally {
      next.persistor.pause();
    }
  });
});

const startInitializedWebStore = async (storage: WebStorage) => {
  const store = makeStore();
  const { persistor } = initializePersistence(store, "test password", storage);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

// Only the desktop app's encrypted storage sets a storageKey; see persistence/desktopLayout.ts.
describe.each([
  {
    platform: "mobile (plain layout)",
    accountsKey: "persist:accounts",
    start: startPersistedStore,
    encodeField: plainLayout.accounts.encodeField,
  },
  {
    platform: "web",
    accountsKey: "maroni:persist:v1:accounts",
    start: startInitializedWebStore,
    encodeField: webLayout("test password").accounts.encodeField,
  },
])("the accounts record on $platform", ({ accountsKey, start, encodeField }) => {
  test("drops a storageKey found in a stored record, and never writes one", async () => {
    const entries = new Map<string, string>();
    const first = await start(makeStorage(entries));
    first.store.dispatch(accountsSlice.actions.addAccount(mockMnemonicAccount(0)));
    await first.persistor.flush();
    first.persistor.pause();
    const record: unknown = JSON.parse(entries.get(accountsKey) ?? "null");
    if (typeof record !== "object" || record === null) {
      throw new Error("Expected the stored accounts record");
    }
    const wrap = { iterations: 600_000, iv: "01", salt: "02", data: "03" };
    entries.set(
      accountsKey,
      JSON.stringify({ ...record, storageKey: await encodeField("storageKey", wrap) })
    );

    const next = await start(makeStorage(entries));
    next.store.dispatch(accountsSlice.actions.addAccount(mockMnemonicAccount(1)));
    await next.persistor.flush();
    next.persistor.pause();

    expect(next.persistor.getState().failed).toBe(false);
    expect(next.store.getState().accounts).not.toHaveProperty("storageKey");
    expect(next.store.getState().accounts.items).toHaveLength(2);
    const rewritten: unknown = JSON.parse(entries.get(accountsKey) ?? "null");
    expect(rewritten).not.toHaveProperty("storageKey");
  });

  test("has the fields it always had, and no storageKey, through secrets changes and resets", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await start(makeStorage(entries));
    const secret = { iv: "01", salt: "02", data: "03" };

    store.dispatch(accountsSlice.actions.addAccount(mockMnemonicAccount(0)));
    store.dispatch(
      accountsSlice.actions.setEncryptedSecrets({ seedPhrases: { fp: secret }, secretKeys: {} })
    );
    store.dispatch({ type: "RESET_ALL" });
    store.dispatch(accountsSlice.actions.reset());
    store.dispatch(accountsSlice.actions.addAccount(mockMnemonicAccount(1)));
    await persistor.flush();
    persistor.pause();

    expect(store.getState().accounts).not.toHaveProperty("storageKey");
    const record: unknown = JSON.parse(entries.get(accountsKey) ?? "null");
    const fields = typeof record === "object" && record !== null ? Object.keys(record) : [];
    expect(fields.toSorted()).toEqual(["_persist", "alerts", "items", "secretKeys", "seedPhrases"]);
  });
});

test.each([
  { name: "no persistence metadata", metadata: undefined },
  { name: "no persistence version", metadata: JSON.stringify({ rehydrated: true }) },
])("rehydrates and migrates an older account with $name", async ({ metadata }) => {
  const account = { ...mockMnemonicAccount(0), isVerified: false };
  const entries = new Map([
    ["persist:accounts", JSON.stringify({ items: JSON.stringify([account]), _persist: metadata })],
  ]);
  const store = makePersistedStore(makeStorage(entries));
  const persistor = persistStore(store);

  try {
    await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
    expect(store.getState().accounts.items).toEqual([{ ...account, isVerified: true }]);
  } finally {
    persistor.pause();
  }
});

const persistedKeys = (entries: Map<string, string>, rootKey: string) => {
  const root: unknown = JSON.parse(entries.get(rootKey) ?? "{}");
  return typeof root === "object" && root !== null ? Object.keys(root) : [];
};

const everythingStored = (entries: Map<string, string>) => Array.from(entries.values()).join("\n");

type StartedStore = {
  dispatch: (action: ReturnType<typeof errorsActions.add>) => unknown;
  getErrors: () => ErrorContext[];
  persistor: {
    getState: () => { bootstrapped: boolean };
    flush: () => Promise<unknown>;
    pause: () => void;
  };
};

const startDesktopStore = (storage: WebStorage): StartedStore => {
  const store = makePersistedStore(storage);
  return {
    dispatch: store.dispatch,
    getErrors: () => store.getState().errors,
    persistor: persistStore(store),
  };
};

const startWebStore = (storage: WebStorage): StartedStore => {
  const store = makeStore();
  return {
    dispatch: store.dispatch,
    getErrors: () => store.getState().errors,
    ...initializePersistence(store, "test password", storage),
  };
};

describe("error log persistence", () => {
  const address = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
  // What withRateLimit throws for a failed TzKT request: the response body ends up in the message.
  const tzktErrorContext = () =>
    getErrorContext(
      new CustomError(`Fetching data from tzkt failed with: 404, {"address":"${address}"}`),
      true
    );

  describe.each([
    { platform: "desktop", start: startDesktopStore, rootKey: "persist:root" },
    { platform: "web", start: startWebStore, rootKey: "maroni:persist:v1:root" },
  ])("on $platform", ({ start, rootKey }) => {
    test("keeps the error log in memory without writing it to storage", async () => {
      const entries = new Map<string, string>();
      const { dispatch, getErrors, persistor } = start(makeStorage(entries));

      try {
        await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
        dispatch(errorsActions.add(tzktErrorContext()));
        await persistor.flush();

        expect(getErrors()).toHaveLength(1);
        expect(getErrors()[0]!.description).toContain(address);
        expect(entries.get(rootKey)).toBeDefined();
        expect(persistedKeys(entries, rootKey)).not.toContain("errors");
        expect(everythingStored(entries)).not.toContain(address);
      } finally {
        persistor.pause();
      }
    });

    test("removes an error log saved by an older version from storage", async () => {
      const entries = new Map([
        [
          "persist:root",
          JSON.stringify({
            errors: JSON.stringify([tzktErrorContext()]),
            _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
          }),
        ],
      ]);
      const { persistor } = start(makeStorage(entries));

      try {
        await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
        // No flush and no further action: the write that follows rehydration must drop it.
        // On web this also covers the older layout: its record is gone once the new one is saved.
        await vi.waitFor(() => {
          expect(entries.get(rootKey)).toBeDefined();
          expect(everythingStored(entries)).not.toContain(address);
        });
        expect(persistedKeys(entries, rootKey)).not.toContain("errors");
      } finally {
        persistor.pause();
      }
    });
  });
});
