import { describe, expect, it } from "vitest";

import { TZEL_WOTS_MAX_KEYS, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { TzelValidationError, TzelWotsExhaustedError, TzelWotsRestoreLockError } from "./errors";
import { MemoryWotsWalStorage, WotsLeafLock } from "./wotsLock";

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
});
