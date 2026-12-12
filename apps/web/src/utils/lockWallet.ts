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

// "passwordChanged" only where the tab could establish it (describeSecretsChange in
// @maroni/state); the other sentence is true in every case.
const CHANGES = {
  passwordChanged: "Your password was changed in another tab. Unlock with your new password.",
  walletChanged: "Your wallet was changed in another tab. Unlock to continue.",
} as const;
const LOST_CHANGES = "Changes you made in this tab just before may not have been saved.";

export type LockReason = {
  readonly change: keyof typeof CHANGES;
  /** This tab had changes that were not written yet; they never are. */
  readonly lostChanges: boolean;
};

/**
 * Locks this tab because another tab changed the seed phrases and keys it holds, so that it
 * reads the wallet again on unlock. Passkey unlock stays as the other tab left it.
 */
export const lockChangedTab = async (reason: LockReason | null): Promise<void> => {
  sessionStorage.clear();
  if (reason !== null) {
    sessionStorage.setItem(LOCK_REASON_KEY, JSON.stringify(reason));
  }
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.reload();
};

const isLockReason = (value: unknown): value is LockReason =>
  typeof value === "object" &&
  value !== null &&
  "change" in value &&
  (value.change === "passwordChanged" || value.change === "walletChanged") &&
  "lostChanges" in value &&
  typeof value.lostChanges === "boolean";

/** What the lock screen says about why this tab locked itself, or null. */
export const readLockReason = (): string | null => {
  try {
    const reason: unknown = JSON.parse(sessionStorage.getItem(LOCK_REASON_KEY) ?? "null");
    if (!isLockReason(reason)) {
      return null;
    }
    return reason.lostChanges
      ? `${CHANGES[reason.change]} ${LOST_CHANGES}`
      : CHANGES[reason.change];
  } catch {
    return null;
  }
};

/** Said once: the next lock of this tab has a reason of its own. */
export const clearLockReason = (): void => {
  sessionStorage.removeItem(LOCK_REASON_KEY);
};
