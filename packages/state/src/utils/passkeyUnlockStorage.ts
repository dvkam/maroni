/**
 * The one entry passkey unlock keeps in this browser (./passkeyUnlock.ts says what is in it).
 *
 * This file stays small: the lock screen reads it before any other code of passkey unlock is
 * loaded, and every path that replaces the wallet or its key, or that locks on purpose, removes the
 * entry through it. The entry is never part of a backup file.
 */
export const PASSKEY_UNLOCK_KEY = "maroni:passkey-unlock:v1";

/** Whether passkey unlock is set up in this browser. */
export const hasPasskeyUnlock = (): boolean => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(PASSKEY_UNLOCK_KEY) !== null;
  } catch {
    return false;
  }
};

/** Turns passkey unlock off in this browser until it is turned on again with the password. */
export const removePasskeyUnlock = (): void => {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(PASSKEY_UNLOCK_KEY);
  }
};
