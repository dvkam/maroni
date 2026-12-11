import { type Middleware, configureStore } from "@reduxjs/toolkit";

import { VERSION, accountsMigrations, mainStoreMigrations } from "./migrations";
import {
  type KeyValueStorage,
  type StorePersistor,
  createPersistor,
} from "./persistence/persistor";
import { webLayout } from "./persistence/webLayout";
import {
  ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  PERSISTED_ROOT_SLICES,
  WEB_PERSISTED_ROOT_SLICES,
  makePersistedReducer,
} from "./reducer";
import { deepFreeze } from "./utils/deepFreeze";

const devFreezeState: Middleware[] =
  process.env["NODE_ENV"] === "production"
    ? []
    : [
        api => next => action => {
          const result = next(action);
          deepFreeze(api.getState());
          return result;
        },
      ];

const localStorageAdapter: KeyValueStorage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
};

const createStore = () => {
  const store = configureStore({
    reducer: makePersistedReducer(),
    middleware: getDefaultMiddleware => getDefaultMiddleware().concat(devFreezeState),
  });
  if (process.env["NODE_ENV"] !== "production") {
    deepFreeze(store.getState());
  }
  return store;
};

// Store for the web client. It starts in memory; `initializePersistence` connects it to
// storage once the user has logged in and the key to the stored state is known.
export const makeStore = () => createStore();

type PersistenceOptions = {
  storage: KeyValueStorage;
  onRestoreError: ((error: unknown) => void) | undefined;
};

const persistenceOptions = new WeakMap<object, PersistenceOptions>();

// Store for the clients without a login step (desktop, mobile): its state is kept as plain
// JSON in storage, in the layout desktop v2.3.8 shipped. `persistStore` starts reading it.
export const makePersistedStore = (
  storage: KeyValueStorage = localStorageAdapter,
  onRestoreError?: (error: unknown) => void
) => {
  const store = createStore();
  persistenceOptions.set(store, { storage, onRestoreError });
  return store;
};

/** Reads the stored state into a store made by `makePersistedStore` and keeps it saved. */
export const persistStore = (store: ReturnType<typeof makePersistedStore>): StorePersistor => {
  const options = persistenceOptions.get(store);
  if (!options) {
    throw new Error("persistStore needs a store made by makePersistedStore");
  }
  return createPersistor(store, {
    storage: options.storage,
    version: VERSION,
    rootSlices: PERSISTED_ROOT_SLICES,
    accountsOmit: ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
    migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
    onRestoreError: options.onRestoreError,
  });
};

/**
 * Connects the web store to storage after login. `nonce` is the key the stored state is
 * encrypted with; see `persistence/webLayout.ts` for the layout.
 */
export const initializePersistence = (
  store: ReturnType<typeof makeStore>,
  nonce: string,
  storage: KeyValueStorage = localStorageAdapter,
  onRestoreError?: (error: unknown) => void
): { persistor: StorePersistor } => {
  if (!nonce) {
    throw new Error("Failed to create persistence configuration");
  }
  return {
    persistor: createPersistor(store, {
      storage,
      version: VERSION,
      rootSlices: WEB_PERSISTED_ROOT_SLICES,
      accountsOmit: ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
      migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
      layout: webLayout(nonce),
      onRestoreError,
    }),
  };
};

export type MaroniStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<MaroniStore["getState"]>;
export type AppDispatch = MaroniStore["dispatch"];
