import { TZEL_WOTS_MAX_KEYS, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { TzelValidationError, TzelWotsExhaustedError, TzelWotsRestoreLockError } from "./errors";
import { type TzelWotsState } from "./types";

export type PersistedWotsRecord = {
  address: string;
  nextIndex: number;
  pendingWalIndex: number | null;
  requiresRollupScan: boolean;
  lastUpdatedAt: number;
};

export interface WotsWalStorage {
  get(address: string): Promise<PersistedWotsRecord | null>;
  set(address: string, record: PersistedWotsRecord): Promise<void>;
  delete(address: string): Promise<void>;
  /**
   * Optional atomic read-modify-write executed inside a single storage transaction
   * (e.g. a single IndexedDB `readwrite` transaction) to prevent cross-tab races.
   */
  update?<T>(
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

  set(address: string, record: PersistedWotsRecord): Promise<void> {
    this.store.set(address, { ...record });
    return Promise.resolve();
  }

  delete(address: string): Promise<void> {
    this.store.delete(address);
    return Promise.resolve();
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
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "address" });
        }
      };
      request.onsuccess = () => resolveDb(request.result);
      request.onerror = () => rejectDb(request.error ?? new Error("Failed to open WOTS+ WAL DB."));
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
        resolveGet(result ? { ...result } : null);
      };
      req.onerror = () => rejectGet(req.error ?? new Error("Failed to read WOTS+ WAL record."));
    });
  }

  async set(address: string, record: PersistedWotsRecord): Promise<void> {
    const db = await this.openDb();
    return new Promise<void>((resolveSet, rejectSet) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ ...record, address });
      tx.oncomplete = () => resolveSet();
      tx.onerror = () => rejectSet(tx.error ?? new Error("Failed to persist WOTS+ WAL record."));
    });
  }

  async delete(address: string): Promise<void> {
    const db = await this.openDb();
    return new Promise<void>((resolveDel, rejectDel) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(address);
      tx.oncomplete = () => resolveDel();
      tx.onerror = () => rejectDel(tx.error ?? new Error("Failed to delete WOTS+ WAL record."));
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
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(address);
      let output: T;
      let hasOutput = false;

      getReq.onsuccess = () => {
        try {
          const existing = getReq.result as PersistedWotsRecord | undefined;
          const { record, result } = updater(existing ? { ...existing } : null);
          output = result;
          hasOutput = true;
          store.put({ ...record, address });
        } catch (err) {
          tx.abort();
          rejectUpdate(err instanceof Error ? err : new Error(String(err)));
        }
      };

      getReq.onerror = () => {
        rejectUpdate(getReq.error ?? new Error("Failed to read WOTS+ WAL record."));
      };

      tx.oncomplete = () => {
        if (hasOutput) {
          resolveUpdate(output);
        }
      };

      tx.onerror = () => {
        rejectUpdate(tx.error ?? new Error("Failed to update WOTS+ WAL record."));
      };

      tx.onabort = () => {
        if (!hasOutput) {
          rejectUpdate(tx.error ?? new Error("WOTS+ WAL transaction aborted."));
        }
      };
    });
  }
}

export const createDefaultWotsWalStorage = (): WotsWalStorage =>
  typeof indexedDB !== "undefined" ? new IndexedDbWotsWalStorage() : new MemoryWotsWalStorage();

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
  address,
  nextIndex: 0,
  pendingWalIndex: null,
  requiresRollupScan: false,
  lastUpdatedAt: now,
});

/**
 * Monotonic write-ahead-logged WOTS+ leaf-index lock.
 *
 * Prevents one-time key reuse across crashes, retries, and backup restores:
 * 1. `prepareNextIndex` persists `pendingWalIndex` before handing out an index.
 * 2. On crash recovery, any unfinished `pendingWalIndex` is burned permanently.
 * 3. `markBackupRestored` blocks signing until `reconcileWithRollupState` advances
 *    past all spent indices observed on the rollup.
 */
export class WotsLeafLock {
  private readonly storage: WotsWalStorage;
  private readonly now: () => number;
  private readonly addressQueues = new Map<string, Promise<unknown>>();

  constructor(
    storage: WotsWalStorage = createDefaultWotsWalStorage(),
    now: () => number = Date.now
  ) {
    this.storage = storage;
    this.now = now;
  }

  private async withCrossTabLock<T>(address: string, task: () => Promise<T>): Promise<T> {
    const webLocks =
      typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : undefined;
    if (webLocks && typeof webLocks.request === "function") {
      return await webLocks.request(`maroni-tzel-wots:${address}`, () => task());
    }
    return await task();
  }

  private enqueue<T>(address: string, task: () => Promise<T>): Promise<T> {
    const previous = this.addressQueues.get(address) ?? Promise.resolve();
    const run = previous.then(
      () => this.withCrossTabLock(address, task),
      () => this.withCrossTabLock(address, task)
    );
    const settled = run.then(
      () => undefined,
      () => undefined
    );
    this.addressQueues.set(address, settled);
    return run;
  }

  private async mutate<T>(
    address: string,
    updater: (record: PersistedWotsRecord) => {
      record: PersistedWotsRecord;
      result: T;
    }
  ): Promise<T> {
    return this.enqueue(address, async () => {
      if (this.storage.update) {
        return this.storage.update(address, existing =>
          updater(existing ?? defaultRecord(address, this.now()))
        );
      }
      const record = await this.readNormalized(address);
      const { record: updated, result } = updater(record);
      await this.storage.set(address, updated);
      return result;
    });
  }

  private async readNormalized(address: string): Promise<PersistedWotsRecord> {
    const existing = await this.storage.get(address);
    if (!existing) {
      return defaultRecord(address, this.now());
    }
    return existing;
  }

  async hasRecord(address: string): Promise<boolean> {
    return this.enqueue(address, async () => (await this.storage.get(address)) !== null);
  }

  async ensureInitialized(address: string): Promise<TzelWotsState> {
    return this.mutate(address, record => ({
      record,
      result: toPublicState(record),
    }));
  }

  async getState(address: string): Promise<TzelWotsState> {
    return this.enqueue(address, async () => {
      const record = await this.readNormalized(address);
      return toPublicState(record);
    });
  }

  async prepareNextIndex(address: string): Promise<WotsLease> {
    return this.mutate(address, record => {
      if (record.requiresRollupScan) {
        throw new TzelWotsRestoreLockError(address);
      }

      // Crash recovery: burn any pending WAL index that was never committed.
      const recoveredNext =
        record.pendingWalIndex !== null
          ? Math.max(record.nextIndex, record.pendingWalIndex + 1)
          : record.nextIndex;

      if (recoveredNext >= TZEL_WOTS_MAX_KEYS) {
        throw new TzelWotsExhaustedError(address, TZEL_WOTS_MAX_KEYS);
      }

      const issuedAt = this.now();
      const updated: PersistedWotsRecord = {
        address,
        nextIndex: recoveredNext,
        pendingWalIndex: recoveredNext,
        requiresRollupScan: false,
        lastUpdatedAt: issuedAt,
      };
      return {
        record: updated,
        result: { address, index: recoveredNext, issuedAt },
      };
    });
  }

  async commitLease(lease: WotsLease): Promise<TzelWotsState> {
    return this.mutate(lease.address, record => {
      const nextIndex = Math.max(record.nextIndex, lease.index + 1);
      const updated: PersistedWotsRecord = {
        address: lease.address,
        nextIndex,
        pendingWalIndex: null,
        requiresRollupScan: record.requiresRollupScan,
        lastUpdatedAt: this.now(),
      };
      return { record: updated, result: toPublicState(updated) };
    });
  }

  async abortLease(lease: WotsLease): Promise<TzelWotsState> {
    // Even if signing failed or was cancelled, burn the prepared index so WOTS+ can never reuse it.
    return this.commitLease(lease);
  }

  async markBackupRestored(address: string): Promise<TzelWotsState> {
    return this.mutate(address, record => {
      const updated: PersistedWotsRecord = {
        ...record,
        requiresRollupScan: true,
        lastUpdatedAt: this.now(),
      };
      return { record: updated, result: toPublicState(updated) };
    });
  }

  async reconcileWithRollupState(
    address: string,
    observedMaxSpentIndex: number
  ): Promise<TzelWotsState> {
    if (!Number.isInteger(observedMaxSpentIndex) || observedMaxSpentIndex < -1) {
      throw new TzelValidationError(
        `observedMaxSpentIndex must be an integer >= -1, received ${observedMaxSpentIndex}.`
      );
    }

    return this.mutate(address, record => {
      const pendingBurn = record.pendingWalIndex !== null ? record.pendingWalIndex + 1 : 0;
      const rollupNext = observedMaxSpentIndex + 1;
      const nextIndex = Math.min(
        TZEL_WOTS_MAX_KEYS,
        Math.max(record.nextIndex, pendingBurn, rollupNext)
      );
      const updated: PersistedWotsRecord = {
        address,
        nextIndex,
        pendingWalIndex: null,
        requiresRollupScan: false,
        lastUpdatedAt: this.now(),
      };
      return { record: updated, result: toPublicState(updated) };
    });
  }
}
