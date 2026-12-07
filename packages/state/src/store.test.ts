import { mockMnemonicAccount } from "@maroni/core";
import { type Storage } from "redux-persist";

import { accountsSlice } from "./slices/accounts/accounts";
import { initializePersistence, makeStore } from "./store";

test("reloads saved accounts after persistence is initialized on an existing store", async () => {
  const entries = new Map<string, string>();
  const getItem = vi.fn(async (key: string) => Promise.resolve(entries.get(key) ?? null));
  const storage: Storage = {
    getItem,
    setItem: async (key: string, value: string) => {
      entries.set(key, value);
      return Promise.resolve();
    },
    removeItem: async (key: string) => {
      entries.delete(key);
      return Promise.resolve();
    },
  };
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
