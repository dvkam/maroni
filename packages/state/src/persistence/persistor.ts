import { type HydratePayload, hydrateAction } from "./hydrate";
import { type MigrationManifest, migrateState } from "./migrate";

/** `localStorage`, React Native's AsyncStorage, or anything shaped like them. */
export type KeyValueStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => unknown;
  removeItem: (key: string) => unknown;
  /** True when every call has finished by the time it returns, as with localStorage. */
  readonly synchronous?: boolean;
};

/** The two records a persistor keeps: the root slices, and the accounts slice. */
export type PersistedRecordName = "root" | "accounts";

export type PersistorState = {
  /** Reading from storage has finished, successfully or not. */
  readonly bootstrapped: boolean;
  /** Some stored data existed but could not be read. */
  readonly failed: boolean;
  /** Which records could not be read, or whose storage failed to answer. */
  readonly failedRecords: readonly PersistedRecordName[];
  /**
   * Storage holds secrets (`PersistorConfig.accountsSecretFields`) other than the ones this
   * persistor read, wrote or holds: another tab replaced them, with a password change for
   * example. From then on it writes nothing.
   */
  readonly superseded: boolean;
  /** When superseded: changes of this store that were not written yet, and now never are. */
  readonly lostChanges: boolean;
};

/** How the stored secrets stand against the ones this store holds. */
export type StoredSecretsState =
  /** Storage holds the secrets this store holds. */
  | "saved"
  /**
   * Storage does not hold them yet: a write is pending or failed, the persistor is paused, or it
   * has nothing to compare with.
   */
  | "unsaved"
  /** Another tab replaced the stored secrets; see `PersistorState.superseded`. */
  | "superseded";

export type StorePersistor = {
  /** Writes pending changes now. With requireAccounts, rejects unless the accounts record is saved and read back. */
  flush: (options?: { requireAccounts?: boolean }) => Promise<void>;
  /** Stops writing. A write that has not started yet is held back. */
  pause: () => void;
  /** Resumes writing with the next state change. */
  persist: () => void;
  /** Removes everything this persistor stored. */
  purge: () => Promise<void>;
  getState: () => PersistorState;
  subscribe: (listener: () => void) => () => void;
  /**
   * Compares the stored secrets with this persistor's copy, after any write already queued, and
   * marks it superseded when another tab has replaced them. A paused persistor compares nothing:
   * this tab is replacing the storage itself.
   */
  checkStoredSecrets: () => Promise<StoredSecretsState>;
};

export type PersistableStore = {
  getState: () => Record<string, unknown>;
  dispatch: (action: ReturnType<typeof hydrateAction>) => unknown;
  subscribe: (listener: () => void) => () => void;
};

/** Where one record lives in storage and how each of its fields is stored. */
export type RecordFormat = {
  readonly key: string;
  /** Turns a field's value into the string that is stored for it. */
  readonly encodeField: (field: string, value: unknown) => string | Promise<string>;
  /** Turns a stored string back into the field's value. Throws when it cannot. */
  readonly decodeField: (field: string, stored: string) => unknown;
};

export type RecordLayout = RecordFormat & {
  /**
   * An older place and format, read only when nothing is stored under `key`. It is never
   * written; once the record has been saved under `key` and read back, it is removed.
   */
  readonly legacy?: Pick<RecordFormat, "key" | "decodeField">;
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
  /**
   * Fields of the accounts record that hold the encrypted secrets, where several tabs share the
   * storage. No record is written unless storage holds the copy of these fields that this
   * persistor read or wrote last, or the very secrets it holds. The fields must be stored as
   * plain JSON, as both layouts store them, and the storage must be `synchronous`, so that the
   * read that compares and the write that follows run in one step; with any other storage this
   * throws. None by default.
   */
  accountsSecretFields?: readonly string[] | undefined;
  /** The clock that bounds `SECRETS_RESTORE_WINDOW_MS`. Defaults to `Date.now`. */
  now?: (() => number) | undefined;
  /** Defaults to `plainLayout`. */
  layout?: { root: RecordLayout; accounts: RecordLayout } | undefined;
  /**
   * When the accounts record cannot be read, leave it exactly as it is: no copy is set aside and
   * nothing is ever written to its key, so the record stays for a reader that can open it.
   * Without it, such a record is set aside like any other and replaced by the store's state. Off
   * by default; the desktop's encrypted storage sets it, where the accounts record carries the
   * only key to the wallet.
   */
  leaveUnreadableAccounts?: boolean | undefined;
  /** Called once for each record that could not be read, with the record's name. */
  onRestoreError?: ((error: unknown, record: PersistedRecordName) => void) | undefined;
};

const plainField: Pick<RecordFormat, "encodeField" | "decodeField"> = {
  encodeField: (_field, value) => JSON.stringify(value),
  decodeField: (_field, stored): unknown => JSON.parse(stored),
};

/**
 * The storage layout redux-persist used: plain JSON under `persist:root` and
 * `persist:accounts`. Desktop and mobile keep it byte for byte, so installed profiles, backup
 * files and older builds keep reading each other's data. The desktop Security section tells the
 * user that this data is not encrypted (apps/desktop/src/utils/securityFacts.ts).
 */
export const plainLayout: { root: RecordLayout; accounts: RecordLayout } = {
  root: { key: "persist:root", ...plainField },
  accounts: { key: "persist:accounts", ...plainField },
};

/** The field of every record that holds its schema version. It is always written as plain JSON. */
export const METADATA_FIELD = "_persist";
// Where a record that cannot be read is kept, next to the key it came from.
const UNREADABLE_SUFFIX = ":unreadable";

type StoredRecord = {
  readonly name: PersistedRecordName;
  readonly format: RecordLayout;
  readonly migrations: MigrationManifest;
  /** The part of the store's state this record holds. */
  readonly select: (state: Record<string, unknown>) => Record<string, unknown>;
  /** The part of a stored record that may go back into the store. */
  readonly restore: (stored: Record<string, unknown>) => Partial<HydratePayload>;
};

type ReadResult =
  | { readonly kind: "missing" }
  | {
      readonly kind: "read";
      readonly values: Record<string, unknown>;
      readonly fromLegacy: boolean;
    }
  // Something is stored, but it does not decode or a migration rejects it.
  | {
      readonly kind: "unreadable";
      readonly text: string;
      readonly error: unknown;
      readonly fromLegacy: boolean;
    }
  // The storage itself failed, so what is stored is unknown.
  | { readonly kind: "unavailable"; readonly error: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStored = (text: string | null): text is string => typeof text === "string" && text !== "";

const shallowEqual = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

const without = (
  values: Record<string, unknown>,
  omitted: readonly string[]
): Record<string, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !omitted.includes(key)));

// The stored text of the given fields of a record, as one string to compare. Text that is not a
// record is kept whole, so that it compares equal only to itself.
const secretsIn = (text: string | null, fields: readonly string[]): string => {
  if (!isStored(text)) {
    return JSON.stringify(fields.map(() => null));
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed)) {
      return JSON.stringify(
        fields.map(field => {
          const value = parsed[field];
          return typeof value === "string" ? value : null;
        })
      );
    }
  } catch {
    // Kept whole below.
  }
  return JSON.stringify({ unparsed: text });
};

// The same for values about to be written: what `secretsIn` reads back once they are stored.
const secretsOf = (values: Record<string, unknown>, fields: readonly string[]): string =>
  JSON.stringify(
    fields.map(field => (values[field] === undefined ? null : JSON.stringify(values[field])))
  );

/**
 * How long after writing new secrets a tab puts them back when it finds the ones they replaced
 * in storage again. Chromium gives each process its own copy of localStorage and brings it up to
 * date shortly after another process writes, so a tab in another process can, for that moment,
 * compare against a copy without the change and write the older secrets back. A copy of exactly
 * the replaced secrets that comes back later than this is taken to be a change made on purpose
 * in another tab, a restored backup for example.
 */
export const SECRETS_RESTORE_WINDOW_MS = 10_000;

const NOT_SYNCHRONOUS =
  "accountsSecretFields needs a synchronous storage: the compare and the write must be one step.";

// Each field is encoded on its own and the resulting object is stringified.
const encodeRecord = async (
  format: Pick<RecordFormat, "encodeField">,
  values: Record<string, unknown>,
  version: number
): Promise<string> => {
  const fields: Record<string, string> = {};
  for (const [field, value] of Object.entries(values)) {
    if (value !== undefined) {
      fields[field] = await format.encodeField(field, value);
    }
  }
  fields[METADATA_FIELD] = JSON.stringify({ version, rehydrated: true });
  return JSON.stringify(fields);
};

const decodeRecord = async (
  format: Pick<RecordFormat, "decodeField">,
  text: string
): Promise<Record<string, unknown>> => {
  const fields: unknown = JSON.parse(text);
  if (!isRecord(fields)) {
    throw new Error("Stored state is not an object.");
  }
  const values: Record<string, unknown> = {};
  for (const [field, stored] of Object.entries(fields)) {
    if (typeof stored !== "string") {
      throw new Error(`Stored field "${field}" is not serialized.`);
    }
    // The version marker goes through the format as well: the older web layout encrypted it
    // in one of its two records.
    const value: unknown = await format.decodeField(field, stored);
    values[field] = value;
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
 *
 * Each record is written whole, from this store's state. Where several tabs share the storage,
 * the secrets of the accounts record (`accountsSecretFields`) are protected from a tab that holds
 * an older copy: right before writing any record, the persistor reads the stored secrets and
 * compares them with the copy it read or wrote last and with the ones it holds. When they are
 * neither, another tab has replaced them, and it writes nothing more.
 *
 * The read and the write run in one synchronous step, so no script in the same browser process
 * can write in between. A tab in another process may still, for a moment, read a copy of the
 * storage that lacks a change just made, and write the older secrets back. The tab that made the
 * change then finds the secrets it replaced in storage again; within `SECRETS_RESTORE_WINDOW_MS`
 * it writes its own back instead of taking that for a change, and the other tab, which then sees
 * storage differ from its copy, stops writing. That needs the changing tab to look at storage
 * within the window, which the storage event of the other tab's write makes it do; when it does
 * not, the older secrets stay, and the changing tab stops writing like any other.
 */
export const createPersistor = (
  store: PersistableStore,
  config: PersistorConfig
): StorePersistor => {
  const { storage, version, rootSlices, accountsOmit, migrations, onRestoreError } = config;
  const layout = config.layout ?? plainLayout;
  const secretFields = config.accountsSecretFields ?? [];
  const now = config.now ?? Date.now;
  if (secretFields.length > 0 && storage.synchronous !== true) {
    throw new Error(NOT_SYNCHRONOUS);
  }

  const accountsRecord: StoredRecord = {
    name: "accounts",
    format: layout.accounts,
    migrations: migrations.accounts,
    select: state => {
      const accounts = state["accounts"];
      return isRecord(accounts) ? without(accounts, accountsOmit) : {};
    },
    restore: stored => ({ accounts: without(stored, [...accountsOmit, METADATA_FIELD]) }),
  };
  const records: readonly StoredRecord[] = [
    {
      name: "root",
      format: layout.root,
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
    accountsRecord,
  ];

  const listeners = new Set<() => void>();
  const dirty = new Set<StoredRecord>();
  const lastSelected = new Map<StoredRecord, Record<string, unknown>>();
  // Records whose stored data must not be written over.
  const blocked = new Set<StoredRecord>();
  // Records that were read from their legacy place and still have a copy there.
  const upgrading = new Set<StoredRecord>();
  // Records written at least once since reading; a change of one of them is the user's.
  const writtenOnce = new Set<StoredRecord>();
  const nothingStored = secretsIn(null, secretFields);
  // The stored text of the secret fields as this persistor read or wrote it last.
  let ownSecrets = nothingStored;
  // This tab's last change of the secrets: what it replaced, what it wrote, and when.
  let ownChange: { readonly from: string; readonly to: string; readonly at: number } | null = null;

  let state: PersistorState = {
    bootstrapped: false,
    failed: false,
    failedRecords: [],
    superseded: false,
    lostChanges: false,
  };
  let paused = false;
  // Bumped whenever earlier pending writes must not reach storage any more.
  let generation = 0;
  let purges = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> = Promise.resolve();
  let requiredAccountSaves = 0;

  const setState = (next: PersistorState) => {
    state = next;
    listeners.forEach(listener => listener());
  };

  const cancelTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  // Another tab replaced the stored secrets. Everything this persistor would still write was
  // made from its older copy, so it writes nothing more. `refused` is the record whose write was
  // refused, if any.
  const supersede = (refused?: StoredRecord) => {
    if (state.superseded) {
      return;
    }
    const lostChanges = [...dirty, ...(refused === undefined ? [] : [refused])].some(
      record => writtenOnce.has(record) && !blocked.has(record)
    );
    cancelTimer();
    dirty.clear();
    setState({ ...state, superseded: true, lostChanges });
  };

  const readStoredSecrets = (): string => {
    const text = storage.getItem(accountsRecord.format.key);
    if (text !== null && typeof text !== "string") {
      throw new Error(NOT_SYNCHRONOUS);
    }
    return secretsIn(text, secretFields);
  };

  // Whether this persistor may write, given `held`, the secrets it holds or is about to write.
  // Storage must hold the copy it read or wrote last, or exactly `held`; otherwise another tab
  // replaced them and the persistor is superseded. Synchronous, so that a write right after it
  // follows in the same step.
  const ownsStoredSecrets = (held: string, refused?: StoredRecord): boolean => {
    if (secretFields.length === 0) {
      return true;
    }
    const stored = readStoredSecrets();
    if (stored === ownSecrets || stored === held) {
      ownSecrets = stored;
      return true;
    }
    if (
      stored === ownChange?.from &&
      stored !== nothingStored &&
      held === ownChange.to &&
      now() - ownChange.at <= SECRETS_RESTORE_WINDOW_MS
    ) {
      // A tab that had not seen this tab's change yet wrote back the secrets it replaced. This
      // tab writes its own again; see SECRETS_RESTORE_WINDOW_MS. A write puts a record back,
      // never removes one, so a record that is gone was removed on purpose.
      ownSecrets = stored;
      dirty.add(accountsRecord);
      scheduleWrite();
      return true;
    }
    supersede(refused);
    return false;
  };

  const heldSecrets = () => secretsOf(accountsRecord.select(store.getState()), secretFields);

  // Removes the legacy copy of a record, but only after what was just saved has been read
  // back and found equal to what was meant to be saved.
  const finishUpgrade = async (record: StoredRecord, saved: Record<string, unknown>) => {
    const { legacy } = record.format;
    if (legacy === undefined) {
      return;
    }
    try {
      const text = await storage.getItem(record.format.key);
      if (!isStored(text)) {
        return;
      }
      const readBack = await decodeRecord(record.format, text);
      const intact = Object.entries(saved).every(
        ([field, value]) =>
          value === undefined || JSON.stringify(readBack[field]) === JSON.stringify(value)
      );
      if (intact) {
        await storage.removeItem(legacy.key);
        upgrading.delete(record);
      }
    } catch {
      // The legacy copy stays; the next save, in this session or a later one, tries again.
    }
  };

  const writeDirtyRecords = async (): Promise<void> => {
    if (paused || state.superseded || !state.bootstrapped) {
      return;
    }
    const startedIn = generation;
    const purgesBefore = purges;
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
        const values = record.select(store.getState());
        const text = await encodeRecord(record.format, values, version);
        // Checked right before writing any record, not when the change was made: a tab that was
        // frozen or busy meanwhile must not write anything over a wallet another tab changed
        // since, secrets or otherwise. The check and the write below run without a pause; see
        // the comment of this function for what that does and does not rule out.
        const held = record === accountsRecord ? secretsOf(values, secretFields) : heldSecrets();
        if (!ownsStoredSecrets(held, record)) {
          return;
        }
        // Encoding can take a while. If the write was called off meanwhile (pause, purge),
        // what was encoded must not reach storage any more.
        if (startedIn !== generation) {
          // After a pause the change is still owed to storage. After a purge it is not: it
          // belonged to what was removed.
          if (purgesBefore === purges) {
            dirty.add(record);
          }
          return;
        }
        await storage.setItem(record.format.key, text);
        if (
          requiredAccountSaves > 0 &&
          record === accountsRecord &&
          (await storage.getItem(record.format.key)) !== text
        ) {
          throw new Error("The account write could not be read back.");
        }
        writtenOnce.add(record);
        if (record === accountsRecord && held !== ownSecrets) {
          // A change of the secrets by this tab, unless it is the rewrite of one.
          if (held !== ownChange?.to) {
            ownChange = { from: ownSecrets, to: held, at: now() };
          }
          ownSecrets = held;
        }
        if (upgrading.has(record)) {
          await finishUpgrade(record, values);
        }
      } catch (error) {
        // Keep it marked so the next change tries again.
        dirty.add(record);
        console.error(`Failed to save ${record.format.key}:`, error);
      }
    }
  };

  const write = async (): Promise<void> => {
    writing = writing.then(writeDirtyRecords);
    return writing;
  };

  const scheduleWrite = () => {
    const hasWritableChange = Array.from(dirty).some(record => !blocked.has(record));
    if (paused || state.superseded || timer !== undefined || !hasWritableChange) {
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
    const { legacy } = record.format;
    let source: Pick<RecordFormat, "decodeField"> = record.format;
    let fromLegacy = false;
    let text: string | null;
    try {
      text = await storage.getItem(record.format.key);
      if (record === accountsRecord) {
        ownSecrets = secretsIn(text, secretFields);
      }
      if (!isStored(text) && legacy !== undefined) {
        text = await storage.getItem(legacy.key);
        source = legacy;
        fromLegacy = true;
      }
    } catch (error) {
      return { kind: "unavailable", error };
    }
    if (!isStored(text)) {
      return { kind: "missing" };
    }
    try {
      const values = await migrateState(
        await decodeRecord(source, text),
        record.migrations,
        version
      );
      return { kind: "read", values, fromLegacy };
    } catch (error) {
      return { kind: "unreadable", text, error, fromLegacy };
    }
  };

  // Copies a record that cannot be read to its own key. An earlier copy is never replaced:
  // it may be the only one of a wallet.
  const setAside = async (record: StoredRecord, text: string): Promise<boolean> => {
    const key = `${record.format.key}${UNREADABLE_SUFFIX}`;
    try {
      const earlier = await storage.getItem(key);
      if (isStored(earlier)) {
        return earlier === text;
      }
      await storage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  };

  const start = async (): Promise<void> => {
    const errors: { readonly error: unknown; readonly record: PersistedRecordName }[] = [];
    let stored: HydratePayload | undefined;

    for (const record of records) {
      const result = await readRecord(record);
      if (result.kind === "read") {
        stored = { root: {}, accounts: {}, ...stored, ...record.restore(result.values) };
        // Also when it was read from its current place: an earlier session may have saved
        // it there without getting to remove the legacy copy.
        if (record.format.legacy !== undefined) {
          upgrading.add(record);
        }
      } else if (result.kind === "unreadable") {
        errors.push({ error: result.error, record: record.name });
        if (record === accountsRecord && config.leaveUnreadableAccounts === true) {
          // Left exactly as it is: no copy, and never written over.
          blocked.add(record);
        } else if (result.fromLegacy) {
          // Saving under the current key would hide the legacy copy from every later start,
          // so the record is not saved at all and the next start tries the legacy copy again.
          blocked.add(record);
        } else if (!(await setAside(record, result.text))) {
          blocked.add(record);
        }
      } else if (result.kind === "unavailable") {
        errors.push({ error: result.error, record: record.name });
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
    setState({
      ...state,
      bootstrapped: true,
      failed: errors.length > 0,
      failedRecords: errors.map(({ record }) => record),
    });
    errors.forEach(({ error, record }) => onRestoreError?.(error, record));
    scheduleWrite();
  };

  const started = start();

  return {
    flush: async options => {
      const requireAccounts = options?.requireAccounts === true;
      if (requireAccounts) {
        requiredAccountSaves += 1;
      }
      try {
        if (requireAccounts) {
          await started;
        }
        cancelTimer();
        await write();
        if (requireAccounts) {
          if (
            paused ||
            state.superseded ||
            blocked.has(accountsRecord) ||
            dirty.has(accountsRecord)
          ) {
            throw new Error("The account could not be saved.");
          }
          const values = accountsRecord.select(store.getState());
          const text = await storage.getItem(accountsRecord.format.key);
          if (!isStored(text)) {
            dirty.add(accountsRecord);
            throw new Error("The saved account could not be read back.");
          }
          const saved = await decodeRecord(accountsRecord.format, text);
          if (
            !shallowEqual(values, accountsRecord.select(store.getState())) ||
            !Object.entries(values).every(
              ([field, value]) =>
                value === undefined || JSON.stringify(saved[field]) === JSON.stringify(value)
            )
          ) {
            dirty.add(accountsRecord);
            throw new Error("The saved account does not match this wallet.");
          }
        }
      } finally {
        if (requireAccounts) {
          requiredAccountSaves -= 1;
        }
      }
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
      purges += 1;
      cancelTimer();
      // What was pending belongs to the data being removed. A change made from here on is
      // marked again and, because the removal is queued like a write, saved after it.
      dirty.clear();
      const removal = writing.then(async () => {
        try {
          for (const { format } of records) {
            await storage.removeItem(format.key);
            await storage.removeItem(`${format.key}${UNREADABLE_SUFFIX}`);
            if (format.legacy !== undefined) {
              await storage.removeItem(format.legacy.key);
            }
          }
          // Nothing is left that a write could destroy.
          blocked.clear();
          upgrading.clear();
          ownSecrets = nothingStored;
          ownChange = null;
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
    checkStoredSecrets: async () => {
      const check = writing.then((): StoredSecretsState => {
        if (state.superseded) {
          return "superseded";
        }
        // Before reading, for a record it never writes, or while this tab replaces the storage
        // itself (a backup being restored, a sign-out), there is nothing to compare with.
        if (paused || !state.bootstrapped || blocked.has(accountsRecord)) {
          return "unsaved";
        }
        const held = heldSecrets();
        if (!ownsStoredSecrets(held)) {
          return "superseded";
        }
        // Decided by what storage holds, not by whether a write is pending: a change of other
        // fields made meanwhile does not make the secrets unsaved.
        if (secretFields.length === 0) {
          return dirty.has(accountsRecord) ? "unsaved" : "saved";
        }
        return readStoredSecrets() === held ? "saved" : "unsaved";
      });
      // Queued like a write, so that it never compares in the middle of this persistor's own.
      writing = check.then(
        () => undefined,
        () => undefined
      );
      return check;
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
