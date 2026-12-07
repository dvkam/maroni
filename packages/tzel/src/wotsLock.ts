import { TZEL_WOTS_MAX_KEYS, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { TzelValidationError, TzelWotsExhaustedError, TzelWotsRestoreLockError } from "./errors";
import { type TzelWotsState } from "./types";

export type PersistedWotsRecord = {
  version?: 2;
  address: string;
  nextIndex: number;
  pendingWalIndex: number | null;
  requiresRollupScan: boolean;
  lastUpdatedAt: number;
};

export interface WotsWalStorage {
  get(address: string): Promise<PersistedWotsRecord | null>;
  /**
   * Read and write in one transaction. Resolve only after the write commits.
   */
  update<T>(
    address: string,
    updater: (existing: PersistedWotsRecord | null) => {
      record: PersistedWotsRecord;
      result: T;
    }
  ): Promise<T>;
}

export class MemoryWotsWalStorage implements WotsWalStorage {
  private readonly store = new Map<string, PersistedWotsRecord>();

  get(address: string): Promise<PersistedWotsRecord | null> {
    const existing = this.store.get(address);
    return Promise.resolve(existing ? { ...existing } : null);
  }

  update<T>(
    address: string,
    updater: (existing: PersistedWotsRecord | null) => {
      record: PersistedWotsRecord;
      result: T;
    }
  ): Promise<T> {
    const existing = this.store.get(address);
    const { record, result } = updater(existing ? { ...existing } : null);
    this.store.set(address, { ...record, address });
    return Promise.resolve(result);
  }
}

const IDB_NAME = "maroni-tzel-wots-wal-v1";
const IDB_STORE = "wots_leaf_locks";

export class IndexedDbWotsWalStorage implements WotsWalStorage {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }
    this.dbPromise = new Promise<IDBDatabase>((resolveDb, rejectDb) => {
      if (typeof indexedDB === "undefined") {
        rejectDb(new Error("IndexedDB is unavailable in this environment."));
        return;
      }
      const request = indexedDB.open(IDB_NAME, 2);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        rejectDb(new Error("Close other Maroni tabs to upgrade WOTS+ storage."));
      };
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "address" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        if (blocked) {
          db.close();
        } else {
          resolveDb(db);
        }
      };
      request.onerror = () => rejectDb(request.error ?? new Error("Failed to open WOTS+ WAL DB."));
    }).catch(error => {
      this.dbPromise = null;
      throw error;
    });
    return this.dbPromise;
  }

  async get(address: string): Promise<PersistedWotsRecord | null> {
    const db = await this.openDb();
    return new Promise<PersistedWotsRecord | null>((resolveGet, rejectGet) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(address);
      req.onsuccess = () => {
        const result = req.result as PersistedWotsRecord | undefined;
        resolveGet(result === undefined ? null : result);
      };
      req.onerror = () => rejectGet(req.error ?? new Error("Failed to read WOTS+ WAL record."));
      tx.onabort = () => rejectGet(tx.error ?? new Error("Failed to read WOTS+ WAL record."));
    });
  }

  async update<T>(
    address: string,
    updater: (existing: PersistedWotsRecord | null) => {
      record: PersistedWotsRecord;
      result: T;
    }
  ): Promise<T> {
    const db = await this.openDb();
    return new Promise<T>((resolveUpdate, rejectUpdate) => {
      const tx = db.transaction(IDB_STORE, "readwrite", { durability: "strict" });
      if (tx.durability !== "strict") {
        tx.abort();
        rejectUpdate(
          new Error("This browser cannot commit WOTS+ reservations with strict durability.")
        );
        return;
      }
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(address);
      let output: T;

      getReq.onsuccess = () => {
        try {
          const existing = getReq.result as PersistedWotsRecord | undefined;
          const { record, result } = updater(existing === undefined ? null : existing);
          output = result;
          store.put({ ...record, address });
        } catch (err) {
          tx.abort();
          rejectUpdate(err);
        }
      };

      getReq.onerror = () => {
        rejectUpdate(getReq.error ?? new Error("Failed to read WOTS+ WAL record."));
      };

      tx.oncomplete = () => resolveUpdate(output);

      tx.onerror = () => {
        rejectUpdate(tx.error ?? new Error("Failed to update WOTS+ WAL record."));
      };

      tx.onabort = () => {
        rejectUpdate(tx.error ?? new Error("WOTS+ WAL transaction aborted."));
      };
    });
  }
}

export const createDefaultWotsWalStorage = (): WotsWalStorage => new IndexedDbWotsWalStorage();

export type WotsLease = {
  address: string;
  index: number;
  issuedAt: number;
};

const toPublicState = (record: PersistedWotsRecord): TzelWotsState => ({
  address: record.address,
  nextIndex: record.nextIndex,
  maxKeys: TZEL_WOTS_MAX_KEYS,
  consumedRatio: record.nextIndex / TZEL_WOTS_MAX_KEYS,
  rotationRecommended: record.nextIndex >= TZEL_WOTS_ROTATION_KEY_COUNT,
  requiresRollupScan: record.requiresRollupScan,
  pendingWalIndex: record.pendingWalIndex,
  lastUpdatedAt: record.lastUpdatedAt,
});

const defaultRecord = (address: string, now: number): PersistedWotsRecord => ({
  version: 2,
  address,
  nextIndex: 0,
  pendingWalIndex: null,
  requiresRollupScan: false,
  lastUpdatedAt: now,
});

const isLeafIndex = (index: number) =>
  Number.isSafeInteger(index) && index >= 0 && index < TZEL_WOTS_MAX_KEYS;

const checkedRecord = (address: string, record: PersistedWotsRecord): PersistedWotsRecord => {
  if (typeof record !== "object") {
    throw new TzelValidationError(`WOTS+ signer state for ${address} is invalid.`);
  }
  const legacy = record.version === undefined;
  const { nextIndex, pendingWalIndex } = record;
  if (
    record.address !== address ||
    (!legacy && record.version !== 2) ||
    (!isLeafIndex(nextIndex) && nextIndex !== TZEL_WOTS_MAX_KEYS) ||
    (pendingWalIndex !== null &&
      (!isLeafIndex(pendingWalIndex) || pendingWalIndex !== nextIndex - (legacy ? 0 : 1))) ||
    typeof record.requiresRollupScan !== "boolean" ||
    !Number.isSafeInteger(record.lastUpdatedAt) ||
    record.lastUpdatedAt < 0
  ) {
    throw new TzelValidationError(`WOTS+ signer state for ${address} is invalid.`);
  }

  // The old record could have issued nextIndex even if its pending marker was cleared.
  return legacy
    ? { ...record, version: 2, nextIndex: Math.min(nextIndex + 1, TZEL_WOTS_MAX_KEYS) }
    : record;
};

const requireRecord = (address: string, record: PersistedWotsRecord | null) => {
  if (record === null) {
    throw new TzelWotsRestoreLockError(address);
  }
  return checkedRecord(address, record);
};

/** Commits each WOTS+ leaf reservation before returning the index to the signer. */
export class WotsLeafLock {
  private readonly storage: WotsWalStorage;
  private readonly now: () => number;

  constructor(
    storage: WotsWalStorage = createDefaultWotsWalStorage(),
    now: () => number = Date.now
  ) {
    this.storage = storage;
    this.now = now;
  }

  private async mutate<T>(
    address: string,
    updater: (record: PersistedWotsRecord) => {
      record: PersistedWotsRecord;
      result: T;
    }
  ): Promise<T> {
    return this.storage.update(address, existing => updater(requireRecord(address, existing)));
  }

  async hasRecord(address: string): Promise<boolean> {
    return (await this.storage.get(address)) !== null;
  }

  /** Create a record for an auth tree that has never been used. */
  async ensureInitialized(address: string): Promise<TzelWotsState> {
    return this.storage.update(address, existing => {
      const record =
        existing === null ? defaultRecord(address, this.now()) : checkedRecord(address, existing);
      return { record, result: toPublicState(record) };
    });
  }

  async getState(address: string): Promise<TzelWotsState> {
    return toPublicState(requireRecord(address, await this.storage.get(address)));
  }

  async prepareNextIndex(address: string): Promise<WotsLease> {
    return this.mutate(address, record => {
      if (record.requiresRollupScan) {
        throw new TzelWotsRestoreLockError(address);
      }

      const index = record.nextIndex;
      if (index >= TZEL_WOTS_MAX_KEYS) {
        throw new TzelWotsExhaustedError(address, TZEL_WOTS_MAX_KEYS);
      }

      const issuedAt = this.now();
      const updated: PersistedWotsRecord = {
        ...record,
        nextIndex: index + 1,
        pendingWalIndex: index,
        lastUpdatedAt: issuedAt,
      };
      return {
        record: updated,
        result: { address, index, issuedAt },
      };
    });
  }

  async commitLease(lease: WotsLease): Promise<TzelWotsState> {
    return this.mutate(lease.address, record => {
      if (!isLeafIndex(lease.index) || lease.index >= record.nextIndex) {
        throw new TzelValidationError(`WOTS+ leaf index ${lease.index} has not been reserved.`);
      }
      if (record.pendingWalIndex !== lease.index) {
        return { record, result: toPublicState(record) };
      }
      const updated: PersistedWotsRecord = {
        ...record,
        pendingWalIndex: null,
        lastUpdatedAt: this.now(),
      };
      return { record: updated, result: toPublicState(updated) };
    });
  }

  async abortLease(lease: WotsLease): Promise<TzelWotsState> {
    // The reservation has already consumed the leaf.
    return this.commitLease(lease);
  }

  async markBackupRestored(address: string): Promise<TzelWotsState> {
    return this.storage.update(address, existing => {
      const now = this.now();
      const record =
        existing === null ? defaultRecord(address, now) : checkedRecord(address, existing);
      const updated: PersistedWotsRecord = {
        ...record,
        requiresRollupScan: true,
        lastUpdatedAt: now,
      };
      return { record: updated, result: toPublicState(updated) };
    });
  }
}
