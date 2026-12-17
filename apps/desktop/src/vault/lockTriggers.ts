import { type IdleLockStorage, startSession, watchIdleLock } from "@maroni/state";

import { type Vault } from "./vault";

type LockingVault = Pick<Vault, "getState" | "subscribe" | "lock" | "isPaused"> &
  Partial<Pick<Vault, "isLockable">>;

/** The part of the preload bridge that says the computer went to sleep or its screen locked. */
export type LockRequests = {
  readonly onLockRequested?: (callback: () => void) => void;
};

// One desktop window needs no browser storage to share its last use or session id.
const memoryIdleStorage = (): IdleLockStorage["local"] => {
  const entries = new Map<string, string>();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
};

/**
 * What locks an open wallet without the person asking (Lock Maroni and `wallet.lock` lock it with
 * the reason "manual"):
 * - No use for `IDLE_LOCK_MS`, through the idle lock the web app uses too
 *   (packages/state/src/session/idleLock.ts). Its session starts each time the wallet opens: an
 *   unlock, the conversion of an earlier version's wallet, or the first account of a new one.
 *   The desktop app has one window, so the session is this window's alone.
 * - The computer going to sleep or its screen locking, which the main process passes on through
 *   the preload bridge (public/electron.js, public/preload.js). It does so again when the computer
 *   wakes, for a page that could not act before it slept.
 *
 * While the vault's storage is paused, for a restore or for off-boarding, the idle lock is
 * stopped: nothing should lock while storage is being replaced or wiped (the vault ignores a lock
 * then too), and a stopped idle lock holds back no event. Its records are in this window's memory,
 * which neither a restore nor off-boarding touches. A resume, when the replacement failed, starts
 * the session again.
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
  const storage = { local: memoryIdleStorage(), session: memoryIdleStorage() };
  // The wallet is open and its storage is not being replaced or wiped.
  const isActive = () =>
    (vault.isLockable?.() ?? vault.getState().status === "open") && !vault.isPaused();
  // Whether the idle lock was started since the vault last became active, and how to stop it
  // while it watches.
  let started = false;
  let stopIdleLock: (() => void) | null = null;

  const onVaultChange = () => {
    const active = isActive();
    if (active && !started) {
      started = true;
      // Opening counts as use; the session is new unless one was used within the period.
      startSession(undefined, storage);
      stopIdleLock = watchIdleLock({
        onEnd: () => {
          stopIdleLock = null;
          void vault.lock("idle");
        },
        holdsKey: isActive,
        storage,
      });
      if (stopIdleLock === null) {
        report("Maroni could not start its idle lock.");
        void vault.lock("idle");
      }
    } else if (!active && started) {
      started = false;
      stopIdleLock?.();
      stopIdleLock = null;
    }
  };

  const stopWatchingVault = vault.subscribe(onVaultChange);
  onVaultChange();
  lockRequests?.onLockRequested?.(() => {
    void vault.lock("system");
  });

  return () => {
    stopWatchingVault();
    stopIdleLock?.();
    stopIdleLock = null;
  };
};
