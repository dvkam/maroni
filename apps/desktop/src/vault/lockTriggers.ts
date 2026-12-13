import { startSession, watchIdleLock } from "@maroni/state";

import { type Vault } from "./vault";

type LockingVault = Pick<Vault, "getState" | "subscribe" | "lock">;

/** The part of the preload bridge that says the computer went to sleep or its screen locked. */
export type LockRequests = {
  readonly onLockRequested?: (callback: () => void) => void;
};

/**
 * What locks an open wallet without the person asking (Lock Maroni and `wallet.lock` lock it with
 * the reason "manual"):
 * - No use for `IDLE_LOCK_MS`, through the idle lock the web app uses too
 *   (packages/state/src/session/idleLock.ts). Its session starts each time the wallet opens: an
 *   unlock, the conversion of an earlier version's wallet, or the first account of a new one.
 *   The desktop app has one window, so the session is this window's alone.
 * - The computer going to sleep or its screen locking, which the main process passes on through
 *   the preload bridge (public/lockRequests.js). It does so again when the computer wakes, for a
 *   page that could not act before it slept.
 *
 * The vault ignores a lock while the wallet is not open, and a second one while it locks.
 * Returns what stops watching the vault and the idle lock; the bridge has no way to remove its
 * listener, which the app never needs.
 */
export const watchLockTriggers = (
  vault: LockingVault,
  {
    lockRequests,
    report,
  }: {
    lockRequests: LockRequests | undefined;
    /** Tells the person's error log what could not be set up. */
    report: (message: string) => void;
  }
): (() => void) => {
  const isOpen = () => vault.getState().status === "open";
  let stopIdleLock: (() => void) | null = null;
  let wasOpen = false;

  const onVaultChange = () => {
    const open = isOpen();
    if (open && !wasOpen) {
      // Opening counts as use; the session is new unless one was used within the period.
      startSession();
      stopIdleLock = watchIdleLock({
        onEnd: () => {
          void vault.lock("idle");
        },
        holdsKey: isOpen,
      });
      if (stopIdleLock === null) {
        report("Maroni could not store when it was last used, so it will not lock by itself.");
      }
    }
    wasOpen = open;
  };

  const stopWatchingVault = vault.subscribe(onVaultChange);
  onVaultChange();
  lockRequests?.onLockRequested?.(() => {
    void vault.lock("system");
  });

  return () => {
    stopWatchingVault();
    stopIdleLock?.();
  };
};
