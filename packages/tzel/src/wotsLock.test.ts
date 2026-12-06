import { describe, expect, it } from "vitest";

import { TZEL_WOTS_MAX_KEYS, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { TzelValidationError, TzelWotsExhaustedError, TzelWotsRestoreLockError } from "./errors";
import {
  IndexedDbWotsWalStorage,
  MemoryWotsWalStorage,
  type PersistedWotsRecord,
  WotsLeafLock,
  type WotsWalStorage,
} from "./wotsLock";

describe("WotsLeafLock", () => {
  const addr = "tzel1testaddress0000000000000000000000000000";

  it("allocates strictly monotonic leaf indices across commits", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage(), () => 1000);
    const lease0 = await lock.prepareNextIndex(addr);
    expect(lease0.index).toBe(0);
    const after0 = await lock.commitLease(lease0);
    expect(after0.nextIndex).toBe(1);
    expect(after0.pendingWalIndex).toBeNull();

    const lease1 = await lock.prepareNextIndex(addr);
    expect(lease1.index).toBe(1);
    const after1 = await lock.commitLease(lease1);
    expect(after1.nextIndex).toBe(2);
  });

  it("burns an uncommitted pending WAL index on crash recovery", async () => {
    const storage = new MemoryWotsWalStorage();
    const lock1 = new WotsLeafLock(storage, () => 1000);
    const crashedLease = await lock1.prepareNextIndex(addr);
    expect(crashedLease.index).toBe(0);
    // Simulate crash: lock1 never commits. New instance recovers from same WAL storage.
    const lock2 = new WotsLeafLock(storage, () => 2000);
    const nextLease = await lock2.prepareNextIndex(addr);
    expect(nextLease.index).toBe(1);
  });

  it("burns the index even when abortLease is called", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    const lease = await lock.prepareNextIndex(addr);
    const stateAfterAbort = await lock.abortLease(lease);
    expect(stateAfterAbort.nextIndex).toBe(1);
    const nextLease = await lock.prepareNextIndex(addr);
    expect(nextLease.index).toBe(1);
  });

  it("refuses to sign after backup restore until reconciled with rollup state", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    await lock.markBackupRestored(addr);

    await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelWotsRestoreLockError);

    // Reconcile with rollup reporting max spent leaf index 41 -> next must be 42
    const reconciled = await lock.reconcileWithRollupState(addr, 41);
    expect(reconciled.requiresRollupScan).toBe(false);
    expect(reconciled.nextIndex).toBe(42);

    // Reconciliation never moves backwards
    const reReconciled = await lock.reconcileWithRollupState(addr, 10);
    expect(reReconciled.nextIndex).toBe(42);

    const lease = await lock.prepareNextIndex(addr);
    expect(lease.index).toBe(42);
  });

  it("signals rotationRecommended at 80% key consumption and rejects at exhaustion", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    const nearRotation = await lock.reconcileWithRollupState(
      addr,
      TZEL_WOTS_ROTATION_KEY_COUNT - 2
    );
    expect(nearRotation.rotationRecommended).toBe(false);

    const atRotation = await lock.reconcileWithRollupState(addr, TZEL_WOTS_ROTATION_KEY_COUNT - 1);
    expect(atRotation.rotationRecommended).toBe(true);

    await lock.reconcileWithRollupState(addr, TZEL_WOTS_MAX_KEYS - 1);
    await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelWotsExhaustedError);
  });

  it("validates observedMaxSpentIndex on reconciliation", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    await expect(lock.reconcileWithRollupState(addr, -2)).rejects.toThrow(TzelValidationError);
    await expect(lock.reconcileWithRollupState(addr, 1.5)).rejects.toThrow(TzelValidationError);
  });

  it("allocates strictly distinct leaves across concurrent WotsLeafLock instances sharing storage", async () => {
    const sharedStorage = new MemoryWotsWalStorage();
    const tabA = new WotsLeafLock(sharedStorage);
    const tabB = new WotsLeafLock(sharedStorage);

    const [leaseA, leaseB] = await Promise.all([
      tabA.prepareNextIndex(addr),
      tabB.prepareNextIndex(addr),
    ]);

    expect(leaseA.index).not.toBe(leaseB.index);
    expect([leaseA.index, leaseB.index].sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it("supports custom WotsWalStorage without atomic update and uses Web Locks when available", async () => {
    const backing = new Map<string, PersistedWotsRecord>();
    const simpleStorage: WotsWalStorage = {
      get: key => Promise.resolve(backing.get(key) ?? null),
      set: (key, rec) => {
        backing.set(key, rec);
        return Promise.resolve();
      },
      delete: key => {
        backing.delete(key);
        return Promise.resolve();
      },
    };
    const requestedLocks: string[] = [];
    const originalLocks = (navigator as unknown as { locks?: unknown }).locks;
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: async <T>(name: string, cb: () => Promise<T>): Promise<T> => {
          requestedLocks.push(name);
          return cb();
        },
      },
    });
    try {
      const lock = new WotsLeafLock(simpleStorage);
      const lease = await lock.prepareNextIndex(addr);
      expect(lease.index).toBe(0);
      await lock.commitLease(lease);
      const state = await lock.getState(addr);
      expect(state.nextIndex).toBe(1);
      expect(requestedLocks).toContain(`maroni-tzel-wots:${addr}`);
    } finally {
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: originalLocks,
      });
    }
  });

  it("performs atomic single-transaction read-modify-write in IndexedDbWotsWalStorage", async () => {
    const records = new Map<string, PersistedWotsRecord>();
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({}),
      transaction: () => {
        const tx: {
          oncomplete: (() => void) | null;
          onerror: (() => void) | null;
          onabort: (() => void) | null;
          error: Error | null;
          abort: () => void;
          objectStore: () => unknown;
        } = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          error: null,
          abort: () => {
            queueMicrotask(() => tx.onabort?.());
          },
          objectStore: () => ({
            get: (key: string) => {
              const req: {
                result: PersistedWotsRecord | undefined;
                onsuccess: (() => void) | null;
                onerror: (() => void) | null;
              } = {
                result: records.get(key),
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => req.onsuccess?.());
              return req;
            },
            put: (value: PersistedWotsRecord) => {
              records.set(value.address, value);
              queueMicrotask(() => tx.oncomplete?.());
            },
            delete: (key: string) => {
              records.delete(key);
              queueMicrotask(() => tx.oncomplete?.());
            },
          }),
        };
        return tx;
      },
    };
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open: () => {
          const req: {
            result: typeof fakeDb;
            onupgradeneeded: (() => void) | null;
            onsuccess: (() => void) | null;
            onerror: (() => void) | null;
          } = {
            result: fakeDb,
            onupgradeneeded: null,
            onsuccess: null,
            onerror: null,
          };
          queueMicrotask(() => {
            req.onupgradeneeded?.();
            req.onsuccess?.();
          });
          return req;
        },
      },
    });
    try {
      const storage = new IndexedDbWotsWalStorage();
      const lock = new WotsLeafLock(storage);
      const lease = await lock.prepareNextIndex(addr);
      expect(lease.index).toBe(0);
      const committed = await lock.commitLease(lease);
      expect(committed.nextIndex).toBe(1);
      await storage.delete(addr);
      expect(await storage.get(addr)).toBeNull();
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        configurable: true,
        value: originalIdb,
      });
    }
  });
});
