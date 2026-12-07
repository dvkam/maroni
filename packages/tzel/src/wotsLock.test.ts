import { describe, expect, it } from "vitest";

import { TZEL_WOTS_MAX_KEYS, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { TzelValidationError, TzelWotsExhaustedError, TzelWotsRestoreLockError } from "./errors";
import {
  IndexedDbWotsWalStorage,
  MemoryWotsWalStorage,
  type PersistedWotsRecord,
  WotsLeafLock,
} from "./wotsLock";

describe("WotsLeafLock", () => {
  const addr = "tzel1testaddress0000000000000000000000000000";

  const recordAt = (nextIndex: number): PersistedWotsRecord => ({
    version: 2,
    address: addr,
    nextIndex,
    pendingWalIndex: null,
    requiresRollupScan: false,
    lastUpdatedAt: 1000,
  });

  it("advances the durable floor before returning each leaf", async () => {
    const storage = new MemoryWotsWalStorage();
    const lock = new WotsLeafLock(storage, () => 1000);
    await lock.ensureInitialized(addr);
    const lease0 = await lock.prepareNextIndex(addr);
    expect(lease0.index).toBe(0);
    expect(await storage.get(addr)).toMatchObject({ nextIndex: 1, pendingWalIndex: 0 });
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
    await lock1.ensureInitialized(addr);
    const crashedLease = await lock1.prepareNextIndex(addr);
    expect(crashedLease.index).toBe(0);
    // Simulate crash: lock1 never commits. New instance recovers from same WAL storage.
    const lock2 = new WotsLeafLock(storage, () => 2000);
    const nextLease = await lock2.prepareNextIndex(addr);
    expect(nextLease.index).toBe(1);
  });

  it("burns the index even when abortLease is called", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    await lock.ensureInitialized(addr);
    const lease = await lock.prepareNextIndex(addr);
    const stateAfterAbort = await lock.abortLease(lease);
    expect(stateAfterAbort.nextIndex).toBe(1);
    const nextLease = await lock.prepareNextIndex(addr);
    expect(nextLease.index).toBe(1);
  });

  it("refuses to sign without a local record and keeps a restored key locked", async () => {
    const lock = new WotsLeafLock(new MemoryWotsWalStorage());
    await expect(lock.getState(addr)).rejects.toThrow(TzelWotsRestoreLockError);
    await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelWotsRestoreLockError);
    expect(await lock.hasRecord(addr)).toBe(false);

    await lock.markBackupRestored(addr);
    expect((await lock.ensureInitialized(addr)).requiresRollupScan).toBe(true);
    await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelWotsRestoreLockError);
  });

  it("signals rotationRecommended at 80% key consumption and rejects at exhaustion", async () => {
    const storage = new MemoryWotsWalStorage();
    const lock = new WotsLeafLock(storage);
    await storage.update(addr, () => ({
      record: recordAt(TZEL_WOTS_ROTATION_KEY_COUNT - 1),
      result: undefined,
    }));
    expect((await lock.getState(addr)).rotationRecommended).toBe(false);
    await lock.prepareNextIndex(addr);
    expect((await lock.getState(addr)).rotationRecommended).toBe(true);

    await storage.update(addr, () => ({
      record: recordAt(TZEL_WOTS_MAX_KEYS - 1),
      result: undefined,
    }));
    expect((await lock.prepareNextIndex(addr)).index).toBe(TZEL_WOTS_MAX_KEYS - 1);
    await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelWotsExhaustedError);
  });

  it.each([{ nextIndex: -1 }, { nextIndex: 1.5 }, { pendingWalIndex: 10 }, { lastUpdatedAt: -1 }])(
    "rejects malformed signer records without replacing them (%j)",
    async fields => {
      const storage = new MemoryWotsWalStorage();
      const lock = new WotsLeafLock(storage);
      const corrupt = { ...recordAt(10), ...fields };
      await storage.update(addr, () => ({ record: corrupt, result: undefined }));
      await expect(lock.ensureInitialized(addr)).rejects.toThrow(TzelValidationError);
      await expect(lock.prepareNextIndex(addr)).rejects.toThrow(TzelValidationError);
      expect(await storage.get(addr)).toEqual(corrupt);
    }
  );

  it("skips a leaf that the old record format could have issued", async () => {
    const storage = new MemoryWotsWalStorage();
    const { version: _version, ...legacy } = recordAt(12);
    await storage.update(addr, () => ({ record: legacy, result: undefined }));
    const lock = new WotsLeafLock(storage);
    expect((await lock.prepareNextIndex(addr)).index).toBe(13);
    expect(await storage.get(addr)).toMatchObject({
      version: 2,
      nextIndex: 14,
      pendingWalIndex: 13,
    });
  });

  it("keeps a later reservation when an older lease completes across tabs", async () => {
    const sharedStorage = new MemoryWotsWalStorage();
    const tabA = new WotsLeafLock(sharedStorage);
    const tabB = new WotsLeafLock(sharedStorage);
    await tabA.ensureInitialized(addr);

    const [leaseA, leaseB] = await Promise.all([
      tabA.prepareNextIndex(addr),
      tabB.prepareNextIndex(addr),
    ]);

    expect(leaseA.index).not.toBe(leaseB.index);
    expect([leaseA.index, leaseB.index].sort((a, b) => a - b)).toEqual([0, 1]);
    expect(await tabA.commitLease(leaseA)).toMatchObject({ nextIndex: 2, pendingWalIndex: 1 });
    const leaseC = await tabA.prepareNextIndex(addr);
    expect(leaseC.index).toBe(2);
    expect(await tabB.abortLease(leaseB)).toMatchObject({ nextIndex: 3, pendingWalIndex: 2 });
    expect(await tabA.commitLease(leaseC)).toMatchObject({ nextIndex: 3, pendingWalIndex: null });
  });

  it("fails closed when IndexedDB is unavailable", async () => {
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: undefined });
    try {
      const lock = new WotsLeafLock();
      await expect(lock.ensureInitialized(addr)).rejects.toThrow("IndexedDB is unavailable");
      await expect(lock.prepareNextIndex(addr)).rejects.toThrow("IndexedDB is unavailable");
    } finally {
      Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: originalIdb });
    }
  });

  it("reserves in one strict IndexedDB transaction and rejects a transaction aborted after put", async () => {
    const records = new Map<string, PersistedWotsRecord>();
    let abortNextWrite = false;
    const durabilityOptions: (IDBTransactionOptions | undefined)[] = [];
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({}),
      transaction: (
        _storeName: string,
        _mode: IDBTransactionMode,
        options?: IDBTransactionOptions
      ) => {
        durabilityOptions.push(options);
        const tx: {
          durability: IDBTransactionDurability | undefined;
          oncomplete: (() => void) | null;
          onerror: (() => void) | null;
          onabort: (() => void) | null;
          error: Error | null;
          abort: () => void;
          objectStore: () => unknown;
        } = {
          durability: options?.durability,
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
              queueMicrotask(() => {
                if (abortNextWrite) {
                  abortNextWrite = false;
                  tx.abort();
                } else {
                  records.set(value.address, value);
                  tx.oncomplete?.();
                }
              });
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
      await lock.ensureInitialized(addr);
      abortNextWrite = true;
      await expect(lock.prepareNextIndex(addr)).rejects.toThrow("transaction aborted");
      expect(records.get(addr)?.nextIndex).toBe(0);
      const lease = await lock.prepareNextIndex(addr);
      expect(lease.index).toBe(0);
      expect(records.get(addr)).toMatchObject({ nextIndex: 1, pendingWalIndex: 0 });
      const committed = await lock.commitLease(lease);
      expect(committed.nextIndex).toBe(1);
      expect(durabilityOptions).toEqual(Array(4).fill({ durability: "strict" }));
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        configurable: true,
        value: originalIdb,
      });
    }
  });
});
