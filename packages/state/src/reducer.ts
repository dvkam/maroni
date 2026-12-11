import { type Action, combineReducers } from "@reduxjs/toolkit";
import { type Storage, persistReducer } from "redux-persist";
import createWebStorage from "redux-persist/lib/storage/createWebStorage";
import { encryptTransform } from "redux-persist-transform-encrypt";

import { createAsyncMigrate } from "./createAsyncMigrate";
import { VERSION, accountsMigrations, mainStoreMigrations } from "./migrations";
import { wcSlice } from "./slices";
import { accountsSlice } from "./slices/accounts/accounts";
import { announcementSlice } from "./slices/announcement";
import { batchesSlice } from "./slices/batches";
import { beaconSlice } from "./slices/beacon";
import { contactsSlice } from "./slices/contacts";
import { errorsSlice } from "./slices/errors";
import { multisigsSlice } from "./slices/multisigs";
import { networksSlice } from "./slices/networks";
import { sessionSlice } from "./slices/session";

let testStorage: Storage | undefined;

const createLocalStorage = (
  factory: typeof createWebStorage | { default: typeof createWebStorage } = createWebStorage
) => (typeof factory === "function" ? factory : factory.default)("local");

const getTestStorage = (): Storage | undefined =>
  process.env["NODE_ENV"] === "test" || process.env["TEST_PARALLEL_INDEX"] !== undefined
    ? (testStorage ??= createLocalStorage())
    : undefined;

export const makeReducer = () => {
  const appReducer = combineReducers({
    accounts: accountsSlice.reducer,
    announcement: announcementSlice.reducer,
    batches: batchesSlice.reducer,
    beacon: beaconSlice.reducer,
    walletconnect: wcSlice.reducer,
    contacts: contactsSlice.reducer,
    errors: errorsSlice.reducer,
    multisigs: multisigsSlice.reducer,
    networks: networksSlice.reducer,
    session: sessionSlice.reducer,
  });

  return (state: Parameters<typeof appReducer>[0], action: Action) => {
    if (action.type === "RESET_ALL") {
      state = undefined;
    }
    return appReducer(state, action);
  };
};

// Persistence baked in at store creation, as shipped in desktop v2.3.8: plain
// redux-persist output (no encryptTransform), so existing desktop localStorage
// keeps rehydrating unchanged and no login step is needed.
export const makePersistedReducer = (storage_?: Storage) => {
  const storage = storage_ ?? getTestStorage() ?? createLocalStorage();

  const rootPersistConfig = {
    key: "root",
    version: VERSION,
    storage,
    // errors holds raw error messages and response bodies: keep it in memory only
    blacklist: ["accounts", "errors", "session"],
    migrate: createAsyncMigrate(mainStoreMigrations, { debug: false }),
  };

  const accountsPersistConfig = {
    key: "accounts",
    version: VERSION,
    storage,
    migrate: createAsyncMigrate(accountsMigrations, { debug: false }),
    blacklist: ["password"],
  };

  const appReducer = combineReducers({
    accounts: persistReducer(accountsPersistConfig, accountsSlice.reducer),
    announcement: announcementSlice.reducer,
    batches: batchesSlice.reducer,
    beacon: beaconSlice.reducer,
    walletconnect: wcSlice.reducer,
    contacts: contactsSlice.reducer,
    errors: errorsSlice.reducer,
    multisigs: multisigsSlice.reducer,
    networks: networksSlice.reducer,
    session: sessionSlice.reducer,
  });

  const rootReducer = (state: Parameters<typeof appReducer>[0], action: Action) => {
    if (action.type === "RESET_ALL") {
      // Reset the accounts through their persisted reducer so they keep the redux-persist
      // marker: without it redux-persist stops writing the slice, and an account added after
      // the reset would be lost on restart.
      const { accounts } = appReducer(state, accountsSlice.actions.reset());
      return { ...appReducer(undefined, action), accounts };
    }
    return appReducer(state, action);
  };

  return persistReducer(rootPersistConfig, rootReducer);
};

export const makePersistConfigs = (
  storage_: Storage | undefined,
  password?: string,
  onRestoreError?: (error: Error) => void
) => {
  const storage = storage_ ?? getTestStorage() ?? createLocalStorage();

  if (!password) {
    return null;
  }

  const rootPersistConfig = {
    key: "root",
    version: VERSION,
    storage,
    // errors holds raw error messages and response bodies: keep it in memory only
    blacklist: ["accounts", "announcement", "errors", "session"],
    migrate: createAsyncMigrate(mainStoreMigrations, { debug: false }),
    transforms: [
      encryptTransform(
        {
          secretKey: password,
          onError:
            onRestoreError ??
            (error => {
              console.error("Error encrypting root state:", error);
            }),
        },
        { whitelist: ["contacts", "batches", "multisigs", "networks"] }
      ),
    ],
  };

  const accountsPersistConfig = {
    key: "accounts",
    version: VERSION,
    storage,
    migrate: createAsyncMigrate(accountsMigrations, { debug: false }),
    blacklist: ["password"],
    transforms: [
      encryptTransform(
        {
          secretKey: password,
          onError:
            onRestoreError ??
            (error => {
              console.error("Error encrypting accounts state:", error);
            }),
        },
        { blacklist: ["defaultAccount", "seedPhrases", "secretKeys"] }
      ),
    ],
  };

  return { rootPersistConfig, accountsPersistConfig };
};
