import { IDLE_LOCK_MS } from "@maroni/state";

import {
  type ChangeReason,
  LOCK_REASON_KEY,
  type LockReason,
  endTabSession,
} from "./sessionExpiry";

/**
 * Lock Maroni: locks every tab. This tab's key is in sessionStorage and the data it fetched is
 * cached in IndexedDB; both are removed, and the reload that follows starts at the lock screen.
 * Every other tab ends its session too, at once or at its next check, and says that Maroni was
 * locked in another tab. The Security menu describes this (./securityFacts.ts).
 *
 * Locking on purpose means "ask for my password next time", so it also turns off passkey unlock
 * in this browser and tells the passkey manager, without waiting for it. A tab that closes or
 * locks after a while without use keeps it.
 */
export const lockWallet = async (): Promise<void> => endTabSession({ cause: "lockedHere" });

/**
 * Locks this tab because another tab changed the seed phrases and keys it holds (`reason`) or
 * removed the wallet (null), so that it reads the wallet again on unlock. Passkey unlock stays as
 * the other tab left it.
 */
export const lockChangedTab = async (reason: ChangeReason | null): Promise<void> =>
  endTabSession(reason === null ? { cause: "walletRemoved" } : { cause: "secretsChanged", reason });

const CHANGES = {
  passwordChanged: "Your password was changed in another tab. Unlock with your new password.",
  walletChanged: "Your wallet was changed in another tab. Unlock to continue.",
} as const;
const LOST_CHANGES = "Changes you made in this tab just before may not have been saved.";
// In whole minutes. Not with formatDuration of the Security facts, which would bring all of them
// into the code the lock screen loads.
const ENDED = {
  idle: `Maroni locked after ${IDLE_LOCK_MS / 60_000} minutes without use.`,
  lockedElsewhere: "Maroni was locked in another tab.",
} as const;

const isLockReason = (value: unknown): value is LockReason =>
  typeof value === "object" &&
  value !== null &&
  (("ended" in value && (value.ended === "idle" || value.ended === "lockedElsewhere")) ||
    ("change" in value &&
      (value.change === "passwordChanged" || value.change === "walletChanged") &&
      "lostChanges" in value &&
      typeof value.lostChanges === "boolean"));

/** What the lock screen says about why this tab locked itself, or null. */
export const readLockReason = (): string | null => {
  try {
    const reason: unknown = JSON.parse(sessionStorage.getItem(LOCK_REASON_KEY) ?? "null");
    if (!isLockReason(reason)) {
      return null;
    }
    if ("ended" in reason) {
      return ENDED[reason.ended];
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
