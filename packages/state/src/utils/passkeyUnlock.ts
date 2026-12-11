import {
  type PasskeyAuthenticator,
  PasskeyUnlockError,
  createPasskeyUnlock,
  decrypt,
  openPasskeyUnlock,
} from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { WRAPPED_NONCE_KEY, getUserNonce } from "./localEncryptionKey";
import {
  PASSKEY_UNLOCK_KEY,
  readPasskeyUnlockGeneration,
  removePasskeyUnlock,
  signalPasskeyUnused,
  writePasskeyUnlock,
} from "./passkeyUnlockStorage";
import { withPasswordAttempt } from "./passwordAttempts";
import { readStoredPasswordSecret } from "../hooks/session";
import { unwrapNonce } from "../persistence/cryptoEnvelope";
import { type AccountsState } from "../slices/accounts/State";

/**
 * Passkey unlock for the web client: the session key (the nonce the stored wallet data is
 * encrypted with) sealed with a passkey of this browser, so that the lock screen can open the
 * wallet without the password.
 *
 * Only the session key is sealed. Seed phrases and secret keys stay encrypted with the password
 * alone, so everything that uses them still asks for it. The seal is bound to the wrapped nonce
 * stored next to it (`WRAPPED_NONCE_KEY`): once that is replaced, by another wallet or a restored
 * backup, the sealed value no longer opens and is removed.
 *
 * Several tabs share the stored entry. Every write and removal starts a new generation
 * (./passkeyUnlockStorage.ts), and both turning it on and unlocking check, after the passkey
 * prompt, that nothing changed while it was open.
 */

type PasswordAccounts = Pick<AccountsState, "defaultAccount" | "seedPhrases" | "secretKeys">;

const NO_PASSWORD = "Passkey unlock works with a wallet that unlocks with a password.";
const NOT_UNLOCKED = "Unlock Maroni with your password before you turn on passkey unlock.";
const KEY_MISMATCH =
  "This tab's session does not belong to the stored wallet. Lock Maroni and unlock it again.";
const CHANGED_MEANWHILE =
  "Passkey unlock changed in another tab, or this tab locked, while the passkey prompt was open. Nothing was turned on.";

/**
 * Passkey unlock was turned off, or replaced, in this browser while the passkey prompt was open.
 * The tab stays locked: the person who turned it off asked for the password next time.
 */
export class PasskeyUnlockTurnedOffError extends CustomError {
  constructor() {
    super("Passkey unlock was turned off in this browser.");
    this.name = "PasskeyUnlockTurnedOffError";
  }
}

// The secret the lock screen checks the password against, as this tab holds it: the default
// account's. It says whether to offer passkey unlock; turning it on reads the stored one.
const defaultAccountSecret = ({ defaultAccount, seedPhrases, secretKeys }: PasswordAccounts) => {
  switch (defaultAccount?.type) {
    case "mnemonic":
      return seedPhrases[defaultAccount.seedFingerPrint];
    case "secret_key":
      return secretKeys[defaultAccount.address.pkh];
    default:
      return undefined;
  }
};

/** Whether this wallet's lock screen asks for a password, which passkey unlock stands in for. */
export const unlocksWithPassword = (accounts: PasswordAccounts): boolean =>
  defaultAccountSecret(accounts) !== undefined;

/**
 * Turns on passkey unlock for the wallet unlocked in this tab. `password` is checked against the
 * stored wallet as it is now, as the lock screen checks it, and a wrong one counts towards the
 * waits. In the app, nobody gets a passkey of theirs accepted without the password, also in a tab
 * left unlocked. (Someone who can run code in an unlocked tab has its session key already and
 * can read the wallet data; the password still guards the secrets.)
 *
 * The key that is sealed is unwrapped afresh with the secret the password opens, and must be the
 * one this tab holds. Nothing is stored when, while the prompt was open, this tab locked, the
 * stored wallet changed, or anything wrote or removed passkey unlock; the new passkey is then
 * reported as unused.
 */
export const enablePasskeyUnlock = async ({
  authenticator,
  password,
}: {
  authenticator: PasskeyAuthenticator;
  password: string;
}): Promise<void> => {
  const encrypted = readStoredPasswordSecret();
  if (encrypted === null) {
    throw new CustomError(NO_PASSWORD);
  }
  const sessionNonce = getUserNonce();
  const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
  if (!sessionNonce || wrapped === null) {
    throw new CustomError(NOT_UNLOCKED);
  }
  const generation = readPasskeyUnlockGeneration();
  const previous = localStorage.getItem(PASSKEY_UNLOCK_KEY);

  const secret = await withPasswordAttempt(async () => decrypt(encrypted, password));
  let nonce: string;
  try {
    nonce = await unwrapNonce(wrapped, secret);
  } catch {
    throw new CustomError(KEY_MISMATCH);
  }
  if (nonce !== sessionNonce) {
    throw new CustomError(KEY_MISMATCH);
  }

  const stored = await createPasskeyUnlock({ authenticator, secret: nonce, binding: wrapped });
  // Checked and written in one synchronous step, so no other tab's change can fall in between:
  // one made before is seen here, one made after removes what is written.
  if (
    localStorage.getItem(WRAPPED_NONCE_KEY) !== wrapped ||
    getUserNonce() !== sessionNonce ||
    readPasskeyUnlockGeneration() !== generation ||
    localStorage.getItem(PASSKEY_UNLOCK_KEY) !== previous
  ) {
    signalPasskeyUnused(stored);
    throw new CustomError(CHANGED_MEANWHILE);
  }
  writePasskeyUnlock(stored);
  // A value this one replaces belongs to a passkey that is no longer used.
  signalPasskeyUnused(previous);
};

/**
 * Opens the session key with the passkey, after it has verified the user.
 *
 * A stored value that will never open (another wallet's, changed, or of an unknown version) is
 * removed before the error is thrown on. When the value was removed or replaced while the prompt
 * was open, this throws `PasskeyUnlockTurnedOffError` and the tab stays locked. A cancelled or
 * refused prompt removes nothing, and nothing here touches the count of wrong passwords.
 */
export const unlockWithPasskey = async (authenticator: PasskeyAuthenticator): Promise<string> => {
  const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
  if (stored === null) {
    throw new PasskeyUnlockTurnedOffError();
  }
  const generation = readPasskeyUnlockGeneration();
  let nonce: string;
  try {
    const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
    if (wrapped === null) {
      throw new PasskeyUnlockError("unreadable");
    }
    nonce = await openPasskeyUnlock({ authenticator, stored, binding: wrapped });
  } catch (error) {
    // Only the value that failed: one stored meanwhile by another tab stays.
    if (
      error instanceof PasskeyUnlockError &&
      error.reason === "unreadable" &&
      localStorage.getItem(PASSKEY_UNLOCK_KEY) === stored
    ) {
      removePasskeyUnlock();
    }
    throw error;
  }
  if (
    localStorage.getItem(PASSKEY_UNLOCK_KEY) !== stored ||
    readPasskeyUnlockGeneration() !== generation
  ) {
    throw new PasskeyUnlockTurnedOffError();
  }
  return nonce;
};
