import { removePasskeyUnlock } from "@maroni/state";

import { clearQueryCacheBeforeLeaving } from "./queryCache";

/**
 * Locks this tab. Its session key is in sessionStorage and the data it fetched is cached in
 * IndexedDB; both are removed, and the reload that follows starts at the lock screen. The Security
 * menu describes this (./securityFacts.ts).
 *
 * Locking on purpose means "ask for my password next time", so it also turns off passkey unlock
 * in this browser and tells the passkey manager, without waiting for it. A tab that closes or
 * runs out of time locks without it and keeps it.
 */
export const lockWallet = async (): Promise<void> => {
  removePasskeyUnlock();
  sessionStorage.clear();
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.reload();
};

// Where a tab that locked itself keeps the reason, for its lock screen after the reload.
export const LOCK_REASON_KEY = "maroni:lock-reason";

const LOCK_REASONS = {
  passwordChanged: "Your password was changed in another tab. Unlock with your new password.",
  walletChanged: "Your wallet was changed in another tab. Unlock to continue.",
} as const;

export type LockReason = keyof typeof LOCK_REASONS;

/**
 * Locks this tab because another tab changed the seed phrases and keys it holds, so that it
 * reads the wallet again on unlock. Passkey unlock stays as the other tab left it.
 */
export const lockChangedTab = async (reason: LockReason | null): Promise<void> => {
  sessionStorage.clear();
  if (reason !== null) {
    sessionStorage.setItem(LOCK_REASON_KEY, reason);
  }
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.reload();
};

/** What the lock screen says about why this tab locked itself, or null. */
export const readLockReason = (): string | null => {
  const reason = sessionStorage.getItem(LOCK_REASON_KEY);
  return reason === "passwordChanged" || reason === "walletChanged" ? LOCK_REASONS[reason] : null;
};

/** Said once: the next lock of this tab has a reason of its own. */
export const clearLockReason = (): void => {
  sessionStorage.removeItem(LOCK_REASON_KEY);
};
