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
  /** Some stored data existed but could not be read. */
  readonly failed: boolean;
};

export type StorePersistor = {
  /** Writes pending changes now and resolves once storage has them. */
  flush: () => Promise<void>;
  /** Stops writing. A write that has not started yet is held back. */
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
// Where a record that cannot be read is kept, next to the key it came from.
const UNREADABLE_SUFFIX = ":unreadable";

type StoredRecord = {
  readonly key: string;
  readonly migrations: MigrationManifest;
  /** The part of the store's state this record holds. */
  readonly select: (state: Record<string, unknown>) => Record<string, unknown>;
  /** The part of a stored record that may go back into the store. */
  readonly restore: (stored: Record<string, unknown>) => Partial<HydratePayload>;
};

type ReadResult =
  | { readonly kind: "missing" }
  | { readonly kind: "read"; readonly values: Record<string, unknown> }
  // Something is stored, but it does not parse or a migration rejects it.
  | { readonly kind: "unreadable"; readonly text: string; readonly error: unknown }
  // The storage itself failed, so what is stored is unknown.
  | { readonly kind: "unavailable"; readonly error: unknown };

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
 * The two records are read independently, so one that cannot be read does not keep the other
 * from loading. It never writes before it has read, and it never writes over stored data it
 * could not read: such a record is first copied to a key of its own (`<key>:unreadable`), where
 * it stays until the storage is purged. Only when that copy cannot be made, or the storage
 * itself failed to answer, does the record stay untouched and unsaved.
 */
export const createPersistor = (
  store: PersistableStore,
  config: PersistorConfig
): StorePersistor => {
  const { storage, version, rootSlices, accountsOmit, migrations, onRestoreError } = config;

  const records: readonly StoredRecord[] = [
    {
      key: ROOT_KEY,
      migrations: migrations.root,
      select: state => Object.fromEntries(rootSlices.map(slice => [slice, state[slice]] as const)),
      restore: stored => ({
        root: Object.fromEntries(
          rootSlices
            .filter(slice => stored[slice] !== undefined)
            .map(slice => [slice, stored[slice]] as const)
        ),
      }),
    },
    {
      key: ACCOUNTS_KEY,
      migrations: migrations.accounts,
      select: state => {
        const accounts = state["accounts"];
        return isRecord(accounts) ? without(accounts, accountsOmit) : {};
      },
      restore: stored => ({ accounts: without(stored, [...accountsOmit, METADATA_FIELD]) }),
    },
  ];

  const listeners = new Set<() => void>();
  const dirty = new Set<StoredRecord>();
  const lastSelected = new Map<StoredRecord, Record<string, unknown>>();
  // Records whose stored data must not be written over.
  const blocked = new Set<StoredRecord>();

  let state: PersistorState = { bootstrapped: false, failed: false };
  let paused = false;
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
    if (paused || !state.bootstrapped) {
      return;
    }
    const startedIn = generation;
    // A copy, because a record that fails to save is marked again inside the loop.
    const pending = Array.from(dirty).filter(record => !blocked.has(record));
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
    const hasWritableChange = Array.from(dirty).some(record => !blocked.has(record));
    if (paused || timer !== undefined || !hasWritableChange) {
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

  const readRecord = async (record: StoredRecord): Promise<ReadResult> => {
    let text: string | null;
    try {
      text = await storage.getItem(record.key);
    } catch (error) {
      return { kind: "unavailable", error };
    }
    if (typeof text !== "string" || text === "") {
      return { kind: "missing" };
    }
    try {
      return {
        kind: "read",
        values: await migrateState(deserialize(text), record.migrations, version),
      };
    } catch (error) {
      return { kind: "unreadable", text, error };
    }
  };

  // Copies a record that cannot be read to its own key. An earlier copy is never replaced:
  // it may be the only one of a wallet.
  const setAside = async (record: StoredRecord, text: string): Promise<boolean> => {
    const key = `${record.key}${UNREADABLE_SUFFIX}`;
    try {
      const earlier = await storage.getItem(key);
      if (typeof earlier === "string" && earlier !== "") {
        return earlier === text;
      }
      await storage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  };

  const start = async (): Promise<void> => {
    const errors: unknown[] = [];
    let stored: HydratePayload | undefined;

    for (const record of records) {
      const result = await readRecord(record);
      if (result.kind === "read") {
        stored = { root: {}, accounts: {}, ...stored, ...record.restore(result.values) };
      } else if (result.kind === "unreadable") {
        errors.push(result.error);
        if (!(await setAside(record, result.text))) {
          blocked.add(record);
        }
      } else if (result.kind === "unavailable") {
        errors.push(result.error);
        blocked.add(record);
      }
    }
    if (stored) {
      store.dispatch(hydrateAction(stored));
    }

    // Everything counts as changed after reading, so one write follows that carries migrated
    // data and drops legacy fields. A blocked record is left out of it.
    markChangedRecords();
    store.subscribe(() => {
      markChangedRecords();
      scheduleWrite();
    });
    setState({ bootstrapped: true, failed: errors.length > 0 });
    errors.forEach(error => onRestoreError?.(error));
    scheduleWrite();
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
      // What was pending belongs to the data being removed. A change made from here on is
      // marked again and, because the removal is queued like a write, saved after it.
      dirty.clear();
      const removal = writing.then(async () => {
        try {
          for (const record of records) {
            await storage.removeItem(record.key);
            await storage.removeItem(`${record.key}${UNREADABLE_SUFFIX}`);
          }
          // Nothing is left that a write could destroy.
          blocked.clear();
        } catch (error) {
          // Something may still be stored: put the current state over it instead.
          for (const record of records) {
            dirty.add(record);
          }
          scheduleWrite();
          throw error;
        }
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
