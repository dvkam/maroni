import { type Middleware, configureStore } from "@reduxjs/toolkit";
import { REHYDRATE, type Storage, persistReducer, persistStore } from "redux-persist";

import { makePersistConfigs, makePersistedReducer, makeReducer } from "./reducer";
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

// Store with persistence baked in at creation (the desktop v2.3.8 model):
// rehydrates existing plain-JSON localStorage at boot, no login step
export const makePersistedStore = (
  storage?: Storage,
  onRestoreError?: (error: unknown) => void
) => {
  const store = configureStore({
    reducer: makePersistedReducer(storage),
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

  const persistor = persistStore(store);

  return { persistor };
};

export type MaroniStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<MaroniStore["getState"]>;
export type AppDispatch = MaroniStore["dispatch"];
