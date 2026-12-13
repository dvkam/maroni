import { Store } from "@tanstack/react-store";

import { VERSION, accountsMigrations, mainStoreMigrations } from "./migrations";
import {
  type KeyValueStorage,
  type PersistableStore,
  type PersistedRecordName,
  type StorePersistor,
  createPersistor,
} from "./persistence/persistor";
import {
  CONVERSION_MARKER_FIELD,
  STORAGE_KEY_FIELD,
  desktopLayout,
  guardDesktopAccountsWrites,
} from "./persistence/desktopLayout";
import { ACCOUNTS_SECRET_FIELDS, webLayout } from "./persistence/webLayout";
import {
  ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  PERSISTED_ROOT_SLICES,
  type RootState,
  WEB_PERSISTED_ROOT_SLICES,
  makePersistedReducer,
} from "./reducer";
import { type ActionLike } from "./slices/actionCreator";
import { deepFreeze } from "./utils/deepFreeze";

export type { RootState } from "./reducer";

/** A function that is dispatched instead of an action and may dispatch and read state itself. */
export type MaroniThunk<TResult> = (dispatch: AppDispatch, getState: () => RootState) => TResult;

export type AppDispatch = {
  <TResult>(thunk: MaroniThunk<TResult>): TResult;
  <TAction extends ActionLike>(action: TAction): TAction;
};

/**
 * The wallet's client state. It changes only through `dispatch`: an action goes through the
 * slice reducers, a thunk gets `dispatch` and `getState`. The state container underneath is
 * not exposed.
 */
export type MaroniStore = {
  getState: () => RootState;
  /** Same as `getState`; the name `@tanstack/react-store` reads from. */
  get: () => RootState;
  dispatch: AppDispatch;
  subscribe: (listener: (state: RootState) => void) => { unsubscribe: () => void };
};

// Outside production every state is frozen, so a reducer or a component that changes state in
// place fails loudly in development and in tests.
const guard = (state: RootState): RootState =>
  process.env["NODE_ENV"] === "production" ? state : deepFreeze(state);

const createStore = (): MaroniStore => {
  const reduce = makePersistedReducer();
  const state = new Store<RootState>(guard(reduce(undefined, { type: "@@maroni/init" })));
  const getState = () => state.get();
  let reducing = false;

  function dispatch<TResult>(thunk: MaroniThunk<TResult>): TResult;
  function dispatch<TAction extends ActionLike>(action: TAction): TAction;
  function dispatch(actionOrThunk: MaroniThunk<unknown> | ActionLike): unknown {
    // The state a reducer returns replaces whatever was set while it ran, so a dispatch from
    // inside a reducer would be lost without a trace.
    if (reducing) {
      throw new Error("Reducers may not dispatch actions.");
    }
    if (typeof actionOrThunk === "function") {
      return actionOrThunk(dispatch, getState);
    }
    state.setState(previous => {
      reducing = true;
      try {
        return guard(reduce(previous, actionOrThunk));
      } finally {
        reducing = false;
      }
    });
    return actionOrThunk;
  }

  return {
    getState,
    get: getState,
    dispatch,
    subscribe: listener => state.subscribe(listener),
  };
};

// What the persistor needs from a store: the same state and dispatch, with a subscription it
// can drop by calling a function.
const persistable = (store: MaroniStore): PersistableStore => ({
  getState: store.getState,
  dispatch: store.dispatch,
  subscribe: listener => {
    const subscription = store.subscribe(listener);
    return () => subscription.unsubscribe();
  },
});

const localStorageAdapter: KeyValueStorage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
  synchronous: true,
};

// Store for the web client. It starts in memory; `initializePersistence` connects it to
// storage once the user has logged in and the key to the stored state is known.
export const makeStore = (): MaroniStore => createStore();

type RestoreErrorHandler = (error: unknown, record: PersistedRecordName) => void;

type PersistenceOptions = {
  storage: KeyValueStorage;
  onRestoreError: RestoreErrorHandler | undefined;
};

const persistenceOptions = new WeakMap<object, PersistenceOptions>();

// Fields of the accounts slice that the plain and the web layouts neither store nor take from a
// stored record or a backup file: the password, and the desktop's wrapped storage key, which only
// the desktop's encrypted storage keeps. Neither app ever has the latter in its state, so what
// they store is the same with or without it in this list.
const ACCOUNTS_FIELDS_NOT_IN_PLAIN_OR_WEB_STORAGE: readonly string[] = [
  ...ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  STORAGE_KEY_FIELD,
];

// Store for the clients without a login step (desktop, mobile): its state is kept as plain
// JSON in storage, in the layout desktop v2.3.8 shipped. `persistStore` starts reading it.
export const makePersistedStore = (
  storage: KeyValueStorage = localStorageAdapter,
  onRestoreError?: RestoreErrorHandler
): MaroniStore => {
  const store = createStore();
  persistenceOptions.set(store, { storage, onRestoreError });
  return store;
};

/** Reads the stored state into a store made by `makePersistedStore` and keeps it saved. */
export const persistStore = (store: MaroniStore): StorePersistor => {
  const options = persistenceOptions.get(store);
  if (!options) {
    throw new Error("persistStore needs a store made by makePersistedStore");
  }
  return createPersistor(persistable(store), {
    storage: options.storage,
    version: VERSION,
    rootSlices: PERSISTED_ROOT_SLICES,
    accountsOmit: ACCOUNTS_FIELDS_NOT_IN_PLAIN_OR_WEB_STORAGE,
    migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
    onRestoreError: options.onRestoreError,
  });
};

/**
 * Connects a desktop store to the encrypted wallet in storage (`persistence/desktopLayout.ts`)
 * once `key`, the storage key, has been unwrapped, or made for a new wallet. It reads and writes
 * the desktop records only: the plain `persist:*` records of an earlier version are converted
 * before this by `convertEarlierWallet` and are never read or removed here.
 *
 * The store must hold the wrapped key (`accountsActions.setStorageKey`) before this is called,
 * or this throws: the accounts record is written whole from the store, and a write without the
 * wrapped key is refused (`guardDesktopAccountsWrites`). An accounts record that cannot be read
 * is left exactly as it is and never written over (`leaveUnreadableAccounts`); the persistor's
 * state then names "accounts" in `failedRecords`, and the caller must not go on as if the wallet
 * had opened. One window writes these records, so there is no check against other tabs.
 */
export const openDesktopPersistence = (
  store: MaroniStore,
  key: string,
  options: {
    storage?: KeyValueStorage | undefined;
    onRestoreError?: RestoreErrorHandler | undefined;
  } = {}
): StorePersistor => {
  if (!key) {
    throw new Error("The desktop wallet cannot be opened without its storage key.");
  }
  if (store.getState().accounts.storageKey === undefined) {
    throw new Error(
      "The desktop wallet cannot be opened before the store holds its wrapped storage key."
    );
  }
  return createPersistor(persistable(store), {
    storage: guardDesktopAccountsWrites(options.storage ?? localStorageAdapter),
    version: VERSION,
    rootSlices: PERSISTED_ROOT_SLICES,
    // The conversion marker is read from the record but never kept: see desktopLayout.ts.
    accountsOmit: [...ACCOUNTS_FIELDS_KEPT_IN_MEMORY, CONVERSION_MARKER_FIELD],
    migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
    layout: desktopLayout(key),
    leaveUnreadableAccounts: true,
    onRestoreError: options.onRestoreError,
  });
};

/**
 * Connects the web store to storage after login. `nonce` is the key the stored state is
 * encrypted with; see `persistence/webLayout.ts` for the layout.
 */
export const initializePersistence = (
  store: MaroniStore,
  nonce: string,
  storage: KeyValueStorage = localStorageAdapter,
  onRestoreError?: RestoreErrorHandler
): { persistor: StorePersistor } => {
  if (!nonce) {
    throw new Error("Failed to create persistence configuration");
  }
  return {
    persistor: createPersistor(persistable(store), {
      storage,
      version: VERSION,
      rootSlices: WEB_PERSISTED_ROOT_SLICES,
      accountsOmit: ACCOUNTS_FIELDS_NOT_IN_PLAIN_OR_WEB_STORAGE,
      migrations: { root: mainStoreMigrations, accounts: accountsMigrations },
      // Every tab of the browser writes the same records. A storage that is not synchronous is
      // never shared between tabs: it is the in-memory one a backup is checked in.
      accountsSecretFields: storage.synchronous === true ? ACCOUNTS_SECRET_FIELDS : undefined,
      layout: webLayout(nonce),
      onRestoreError,
    }),
  };
};
