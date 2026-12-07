import { describe, expect, it, vi } from "vitest";

import { TZEL_ALLOWED_NETWORK, TZEL_WOTS_ROTATION_KEY_COUNT } from "./constants";
import { createSimulatedMemoCiphertext } from "./crypto";
import { TzelMainnetForbiddenError, TzelWotsRestoreLockError } from "./errors";
import { TzelProverClient } from "./proverClient";
import { TzelVaultController } from "./vaultController";
import { MemoryWotsWalStorage, WotsLeafLock } from "./wotsLock";

describe("TzelVaultController", () => {
  const createController = (network: string = TZEL_ALLOWED_NETWORK) => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline"));
    const wotsLock = new WotsLeafLock(new MemoryWotsWalStorage());
    const proverClient = new TzelProverClient({
      fetchImpl: fetchMock,
      allowSimulatedFallback: true,
    });
    return {
      controller: new TzelVaultController({ network, wotsLock, proverClient }),
      wotsLock,
    };
  };

  it("refuses initialization on Mainnet", async () => {
    const { controller } = createController("mainnet");
    await expect(controller.initialize()).rejects.toThrow(TzelMainnetForbiddenError);
  });

  it("runs shield, privateSend, and unshield while advancing WOTS+ indices", async () => {
    const { controller } = createController();
    const init = await controller.initialize(new Uint8Array(32).fill(3));
    expect(init.initialized).toBe(true);
    expect(init.balanceMutez).toBe(0n);

    const shieldReceipt = await controller.shield({ amountMutez: 5_000_000n });
    expect(shieldReceipt.kind).toBe("shield");
    expect(shieldReceipt.wotsLeafIndex).toBeNull();
    expect(controller.getSnapshot().balanceMutez).toBe(5_000_000n);

    const sendReceipt = await controller.privateSend({
      recipient: "tzel1recipient0000000000000000000000000000",
      amountMutez: 1_000_000n,
    });
    expect(sendReceipt.wotsLeafIndex).toBe(0);
    // 5_000_000 - 1_000_000 - 100_000 (protocol) - 10_000 (DAL) = 3_890_000
    expect(controller.getSnapshot().balanceMutez).toBe(3_890_000n);
    expect(controller.getSnapshot().wotsState?.nextIndex).toBe(1);

    const unshieldReceipt = await controller.unshield({
      recipient: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
      amountMutez: 1_000_000n,
    });
    expect(unshieldReceipt.wotsLeafIndex).toBe(1);
    expect(controller.getSnapshot().balanceMutez).toBe(2_780_000n);
    expect(controller.getSnapshot().wotsState?.nextIndex).toBe(2);
  });

  it("blocks spend after backup restore until reconciled", async () => {
    const { controller } = createController();
    await controller.initialize(new Uint8Array(32).fill(5));
    await controller.shield({ amountMutez: 2_000_000n });
    await controller.markBackupRestored();

    await expect(
      controller.privateSend({
        recipient: "tzel1recipient0000000000000000000000000000",
        amountMutez: 500_000n,
      })
    ).rejects.toThrow(TzelWotsRestoreLockError);

    await controller.reconcileAfterRestore(12);
    const receipt = await controller.privateSend({
      recipient: "tzel1recipient0000000000000000000000000000",
      amountMutez: 500_000n,
    });
    expect(receipt.wotsLeafIndex).toBe(13);
  });

  it("auto-rotates diversified address once 80% of WOTS+ keys are consumed", async () => {
    const { controller, wotsLock } = createController();
    const initial = await controller.initialize(new Uint8Array(32).fill(11));
    const firstAddress = initial.activeAddress!.address;
    await controller.shield({ amountMutez: 2_000_000n });

    // Advance WOTS+ state to right before 80% threshold
    await wotsLock.reconcileWithRollupState(firstAddress, TZEL_WOTS_ROTATION_KEY_COUNT - 2);

    await controller.privateSend({
      recipient: "tzel1recipient0000000000000000000000000000",
      amountMutez: 500_000n,
    });

    const after = controller.getSnapshot();
    expect(after.activeAddress!.address).not.toBe(firstAddress);
    expect(after.activeAddress!.diversificationIndex).toBe(1);
    expect(after.wotsState?.nextIndex).toBe(0);
  });

  it("scans notes from detection service, supports cancellation, and handles insufficient balance", async () => {
    const seed = new Uint8Array(32).fill(19);
    const { controller } = createController();
    const snap = await controller.initialize(seed);
    expect(snap.initialized).toBe(true);

    // Insufficient balance check
    await expect(
      controller.privateSend({
        recipient: "tzel1recipient0000000000000000000000000000",
        amountMutez: 1_000_000n,
      })
    ).rejects.toThrow(/Insufficient shielded balance/);

    // Scan notes with mocked detection endpoint (authenticated ciphertext + forged memo)
    const validCiphertext = await createSimulatedMemoCiphertext(
      seed,
      0,
      "cm_detected_1",
      2_000_000n,
      snap.activeAddress!.viewingTag
    );
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            memos: [
              {
                commitment: "cm_detected_1",
                ciphertextHex: validCiphertext,
                viewingTag: snap.activeAddress!.viewingTag,
                diversificationIndex: 0,
              },
              {
                commitment: "cm_forged_1",
                ciphertextHex: "deadbeef",
                viewingTag: snap.activeAddress!.viewingTag,
                amountMutezHint: "50000000",
                diversificationIndex: 0,
              },
            ],
          }),
          { status: 200 }
        )
      )
    );
    const scanController = new TzelVaultController({
      network: TZEL_ALLOWED_NETWORK,
      wotsLock: new WotsLeafLock(new MemoryWotsWalStorage()),
      proverClient: new TzelProverClient({ fetchImpl: fetchMock }),
    });
    await scanController.initialize(seed);
    // Rotate to a new diversified address; scanning must still detect notes sent to index 0
    await scanController.rotateDiversifiedAddress();
    const added = await scanController.scanNotes();
    expect(added).toBe(1);
    expect(scanController.getSnapshot().balanceMutez).toBe(2_000_000n);
    // Duplicate scan does not double-count
    expect(await scanController.scanNotes()).toBe(0);

    // Cancellation during simulated proof
    const pending = controller.shield({ amountMutez: 1_000_000n });
    controller.cancelActiveProof();
    await expect(pending).rejects.toThrow();
    expect(controller.getSnapshot().proverProgress.stage).toBe("cancelled");
    controller.dispose();
  });

  it("locks signing for rollup scan when unlocking an existing seed in a profile with no WOTS+ WAL", async () => {
    const seed = new Uint8Array(32).fill(11);
    const sameProfileWal = new MemoryWotsWalStorage();

    // First creation writes initial WAL record; reload in same profile unlocks without restore lock
    const initial = new TzelVaultController({
      network: TZEL_ALLOWED_NETWORK,
      wotsLock: new WotsLeafLock(sameProfileWal),
      proverClient: new TzelProverClient({ allowSimulatedFallback: true }),
    });
    await initial.initialize(seed);
    expect(initial.getSnapshot().wotsState?.requiresRollupScan).toBe(false);
    initial.lock();

    const reloaded = new TzelVaultController({
      network: TZEL_ALLOWED_NETWORK,
      wotsLock: new WotsLeafLock(sameProfileWal),
      proverClient: new TzelProverClient({ allowSimulatedFallback: true }),
    });
    await reloaded.initialize(seed, { restoredFromBackup: true });
    expect(reloaded.getSnapshot().wotsState?.requiresRollupScan).toBe(false);

    // Restoring the same encrypted seed into a fresh browser profile (empty WAL) must lock signing
    const restoredFreshProfile = new TzelVaultController({
      network: TZEL_ALLOWED_NETWORK,
      wotsLock: new WotsLeafLock(new MemoryWotsWalStorage()),
      proverClient: new TzelProverClient({ allowSimulatedFallback: true }),
    });
    await restoredFreshProfile.initialize(seed, { restoredFromBackup: true });
    expect(restoredFreshProfile.getSnapshot().wotsState?.requiresRollupScan).toBe(true);
    await restoredFreshProfile.shield({ amountMutez: 2_000_000n });
    await expect(
      restoredFreshProfile.privateSend({
        amountMutez: 500_000n,
        recipient: "tzel1recipient0000000000000000000000000000",
      })
    ).rejects.toThrow(TzelWotsRestoreLockError);
  });
});
