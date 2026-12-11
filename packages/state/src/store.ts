import { type Middleware, configureStore } from "@reduxjs/toolkit";
import {
  REHYDRATE,
  type Storage,
  persistReducer,
  persistStore as startReduxPersist,
} from "redux-persist";

import { VERSION, accountsMigrations, mainStoreMigrations } from "./migrations";
import {
  type KeyValueStorage,
  type StorePersistor,
  createPersistor,
} from "./persistence/persistor";
import {
  ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  PERSISTED_ROOT_SLICES,
  makePersistConfigs,
  makePersistedReducer,
  makeReducer,
} from "./reducer";
import { accountsSlice } from "./slices/accounts/accounts";
import { deepFreeze } from "./utils/deepFreeze";

const middleware = {
  serializableCheck: {
    // Needed to remove warning
    // https://github.com/rt2zz/redux-persist/issues/988#issuecomment-552242978
    ignoredActions: [
      "persist/FLUSH",
      "persist/REHYDRATE",
      "persist/PAUSE",
      "persist/PERSIST",
      "persist/PURGE",
      "persist/REGISTER",
    ],
  },
};

const observeRehydration = (onRestoreError: ((error: unknown) => void) | undefined): Middleware[] =>
  onRestoreError === undefined
    ? []
    : [
        () => next => action => {
          if (
            typeof action === "object" &&
            action !== null &&
            "type" in action &&
            action.type === REHYDRATE
          ) {
            if ("err" in action && action.err !== undefined) {
              onRestoreError(action.err);
            }
            try {
              return next(action);
            } catch (error) {
              onRestoreError(error);
              return undefined;
            }
          }
          return next(action);
        },
      ];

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

// Create initial store without persistence
export const makeStore = (onRestoreError?: (error: unknown) => void) => {
  const rootReducer = makeReducer();

  const store = configureStore({
    reducer: rootReducer,
    middleware: getDefaultMiddleware =>
      getDefaultMiddleware(middleware).concat([
        ...observeRehydration(onRestoreError),
        ...devFreezeState,
      ]),
  });
  if (process.env["NODE_ENV"] !== "production") {
    deepFreeze(store.getState());
  }
  return store;
};

const localStorageAdapter: KeyValueStorage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
};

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
  const store = configureStore({
    reducer: makePersistedReducer(),
    middleware: getDefaultMiddleware => getDefaultMiddleware(middleware).concat(devFreezeState),
  });
  if (process.env["NODE_ENV"] !== "production") {
    deepFreeze(store.getState());
  }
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

// Initialize persistence after authentication
export const initializePersistence = (
  store: ReturnType<typeof makeStore>,
  password: string,
  storage?: Storage,
  onRestoreError?: (error: Error) => void
) => {
  const configs = makePersistConfigs(storage, password, onRestoreError);
  if (!configs) {
    throw new Error("Failed to create persistence configuration");
  }

  const { rootPersistConfig, accountsPersistConfig } = configs;
  const rootReducer = makeReducer();

  // Create persisted reducers
  const persistedRootReducer = persistReducer<ReturnType<typeof rootReducer>>(
    rootPersistConfig,
    rootReducer
  );
  const persistedAccountsReducer = persistReducer<ReturnType<typeof accountsSlice.reducer>>(
    accountsPersistConfig,
    accountsSlice.reducer
  );

  // Combine persisted reducers
  const finalReducer: Parameters<typeof store.replaceReducer>[0] = (state, action) => {
    const rootState = persistedRootReducer(state, action);

    if (state?.accounts) {
      const accountsState = persistedAccountsReducer(state.accounts, action);
      return { ...rootState, accounts: accountsState };
    }

    return rootState;
  };

  // Update store's reducer
  store.replaceReducer(finalReducer);

  const persistor = startReduxPersist(store);

  return { persistor };
};

export type MaroniStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<MaroniStore["getState"]>;
export type AppDispatch = MaroniStore["dispatch"];
