import { type MigrationManifest } from "../createAsyncMigrate";
import { type HydratePayload, hydrateAction } from "./hydrate";
import { migrateState } from "./migrate";

/** `localStorage`, React Native's AsyncStorage, or anything shaped like them. */
export type KeyValueStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => unknown;
  removeItem: (key: string) => unknown;
};

export type PersistorState = {
  /** Reading from storage has finished, successfully or not. */
  readonly bootstrapped: boolean;
  /** Stored data existed but could not be read. Nothing is written while this is set. */
  readonly failed: boolean;
};

export type StorePersistor = {
  /** Writes pending changes now and resolves once storage has them. */
  flush: () => Promise<void>;
  /** Stops writing. A write that has not reached storage yet is dropped. */
  pause: () => void;
  /** Resumes writing with the next state change. */
  persist: () => void;
  /** Removes everything this persistor stored. */
  purge: () => Promise<void>;
  getState: () => PersistorState;
  subscribe: (listener: () => void) => () => void;
};

export type PersistableStore = {
  getState: () => Record<string, unknown>;
  dispatch: (action: ReturnType<typeof hydrateAction>) => unknown;
  subscribe: (listener: () => void) => () => void;
};

export type PersistorConfig = {
  storage: KeyValueStorage;
  /** Schema version written with every record and used to pick migrations on read. */
  version: number;
  /** Top-level slices kept in the root record. The accounts slice has its own record. */
  rootSlices: readonly string[];
  /** Fields of the accounts slice that stay in memory. */
  accountsOmit: readonly string[];
  migrations: { root: MigrationManifest; accounts: MigrationManifest };
  onRestoreError?: ((error: unknown) => void) | undefined;
};

// The storage layout redux-persist used. It is kept byte for byte so installed desktop and
// mobile profiles, backup files and older builds keep reading each other's data.
const ROOT_KEY = "persist:root";
const ACCOUNTS_KEY = "persist:accounts";
const METADATA_FIELD = "_persist";

type StoredRecord = {
  readonly key: string;
  readonly select: (state: Record<string, unknown>) => Record<string, unknown>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const shallowEqual = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

const without = (
  values: Record<string, unknown>,
  omitted: readonly string[]
): Record<string, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !omitted.includes(key)));

// Each field is stringified on its own and the result is stringified again.
const serialize = (values: Record<string, unknown>, version: number): string => {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      fields[key] = JSON.stringify(value);
    }
  }
  fields[METADATA_FIELD] = JSON.stringify({ version, rehydrated: true });
  return JSON.stringify(fields);
};

const deserialize = (text: string): Record<string, unknown> => {
  const fields: unknown = JSON.parse(text);
  if (!isRecord(fields)) {
    throw new Error("Stored state is not an object.");
  }
  const values: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fields)) {
    if (typeof field !== "string") {
      throw new Error(`Stored field "${key}" is not serialized.`);
    }
    const value: unknown = JSON.parse(field);
    values[key] = value;
  }
  return values;
};

/**
 * Keeps a store's persisted slices in storage: reads them once, hands them to the store with
 * `hydrateAction`, then writes every later change.
 *
 * It never writes before it has read, and if stored data exists but cannot be read it stops
 * writing altogether, so a broken read can never replace a stored wallet with an empty one.
 */
export const createPersistor = (
  store: PersistableStore,
  config: PersistorConfig
): StorePersistor => {
  const { storage, version, rootSlices, accountsOmit, migrations, onRestoreError } = config;

  const records: readonly StoredRecord[] = [
    {
      key: ROOT_KEY,
      select: state => Object.fromEntries(rootSlices.map(slice => [slice, state[slice]] as const)),
    },
    {
      key: ACCOUNTS_KEY,
      select: state => {
        const accounts = state["accounts"];
        return isRecord(accounts) ? without(accounts, accountsOmit) : {};
      },
    },
  ];

  const listeners = new Set<() => void>();
  const dirty = new Set<StoredRecord>();
  const lastSelected = new Map<StoredRecord, Record<string, unknown>>();

  let state: PersistorState = { bootstrapped: false, failed: false };
  let paused = false;
  let blocked = false;
  // Bumped whenever earlier pending writes must not reach storage any more.
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> = Promise.resolve();

  const setState = (next: PersistorState) => {
    state = next;
    listeners.forEach(listener => listener());
  };

  const cancelTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  const writeDirtyRecords = async (): Promise<void> => {
    if (paused || blocked || !state.bootstrapped) {
      return;
    }
    const startedIn = generation;
    // A copy, because a record that fails to save is marked again inside the loop.
    const pending = Array.from(dirty);
    for (const record of pending) {
      if (startedIn !== generation) {
        return;
      }
      dirty.delete(record);
      try {
        // The state is read here, not before the loop: a change that arrives later marks the
        // record again, so storage never ends up behind the store.
        await storage.setItem(record.key, serialize(record.select(store.getState()), version));
      } catch (error) {
        // Keep it marked so the next change tries again.
        dirty.add(record);
        console.error(`Failed to save ${record.key}:`, error);
      }
    }
  };

  const write = async (): Promise<void> => {
    writing = writing.then(writeDirtyRecords);
    return writing;
  };

  const scheduleWrite = () => {
    if (paused || blocked || dirty.size === 0 || timer !== undefined) {
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      void write();
    }, 0);
  };

  const markChangedRecords = () => {
    const current = store.getState();
    for (const record of records) {
      const selected = record.select(current);
      const previous = lastSelected.get(record);
      if (previous === undefined || !shallowEqual(previous, selected)) {
        lastSelected.set(record, selected);
        dirty.add(record);
      }
    }
  };

  const readRecord = async (
    key: string,
    manifest: MigrationManifest
  ): Promise<Record<string, unknown> | null> => {
    const text = await storage.getItem(key);
    if (typeof text !== "string") {
      return null;
    }
    return migrateState(deserialize(text), manifest, version);
  };

  const hydrate = async (): Promise<void> => {
    const root = await readRecord(ROOT_KEY, migrations.root);
    const accounts = await readRecord(ACCOUNTS_KEY, migrations.accounts);
    if (root === null && accounts === null) {
      return;
    }
    const payload: HydratePayload = {
      root: Object.fromEntries(
        rootSlices
          .filter(slice => root?.[slice] !== undefined)
          .map(slice => [slice, root?.[slice]] as const)
      ),
      accounts: without(accounts ?? {}, [...accountsOmit, METADATA_FIELD]),
    };
    store.dispatch(hydrateAction(payload));
  };

  const start = async (): Promise<void> => {
    let failure: { error: unknown } | undefined;
    try {
      await hydrate();
    } catch (error) {
      failure = { error };
      blocked = true;
    }
    // Everything counts as changed after reading, so one write follows that carries migrated
    // data and drops legacy fields. While blocked that write is held back.
    markChangedRecords();
    store.subscribe(() => {
      markChangedRecords();
      scheduleWrite();
    });
    setState({ bootstrapped: true, failed: failure !== undefined });
    if (failure) {
      onRestoreError?.(failure.error);
    } else {
      scheduleWrite();
    }
  };

  void start();

  return {
    flush: async () => {
      cancelTimer();
      return write();
    },
    pause: () => {
      paused = true;
      generation += 1;
      cancelTimer();
    },
    persist: () => {
      paused = false;
    },
    purge: async () => {
      generation += 1;
      cancelTimer();
      // Queued like a write, so a change made while the records are being removed is
      // written after the removal instead of being removed with them.
      const removal = writing.then(async () => {
        dirty.clear();
        await storage.removeItem(ROOT_KEY);
        await storage.removeItem(ACCOUNTS_KEY);
        // Nothing is left that a write could destroy.
        blocked = false;
      });
      writing = removal.catch(() => {});
      return removal;
    },
    getState: () => state,
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
