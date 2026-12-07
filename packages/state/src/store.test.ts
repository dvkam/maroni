import { mockMnemonicAccount } from "@maroni/core";
import { type WebStorage, persistStore } from "redux-persist";

import { accountsSlice } from "./slices/accounts/accounts";
import { initializePersistence, makePersistedStore, makeStore } from "./store";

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
  expect(getItem).toHaveBeenCalledWith("persist:root");
  expect(getItem).toHaveBeenCalledWith("persist:accounts");
  expect(nextStore.getState().accounts.items).toEqual([account]);
  nextPersistor.pause();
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
