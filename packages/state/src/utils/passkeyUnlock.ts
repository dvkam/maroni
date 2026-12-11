import {
  type PasskeyAuthenticator,
  PasskeyUnlockError,
  createPasskeyUnlock,
  decrypt,
  openPasskeyUnlock,
  passkeyUnlockCredentialId,
} from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { WRAPPED_NONCE_KEY, getUserNonce } from "./localEncryptionKey";
import { PASSKEY_UNLOCK_KEY, removePasskeyUnlock } from "./passkeyUnlockStorage";
import { withPasswordAttempt } from "./passwordAttempts";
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
 */

type PasswordAccounts = Pick<AccountsState, "defaultAccount" | "seedPhrases" | "secretKeys">;

const NO_PASSWORD = "Passkey unlock works with a wallet that unlocks with a password.";
const NOT_UNLOCKED = "Unlock Maroni with your password before you turn on passkey unlock.";
const KEY_MISMATCH =
  "This tab's session does not belong to the stored wallet. Lock Maroni and unlock it again.";

// The secret the lock screen checks the password against: the default account's.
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

// The passkey manager is told when a passkey stops being used, where the browser can. Nothing
// depends on it.
const forgetPasskey = (authenticator: Pick<PasskeyAuthenticator, "forget">, stored: string) => {
  const credentialId = passkeyUnlockCredentialId(stored);
  if (credentialId === null) {
    return;
  }
  try {
    void authenticator.forget?.(credentialId).catch(() => undefined);
  } catch {
    // The passkey stays in the passkey manager.
  }
};

/**
 * Turns on passkey unlock for the wallet unlocked in this tab. `password` is checked as on the
 * lock screen, and a wrong one counts towards the waits, so someone who finds an unlocked tab
 * cannot add a passkey of their own.
 *
 * The key that is sealed is unwrapped afresh with the secret the password opens, and must be the
 * one this tab holds.
 */
export const enablePasskeyUnlock = async ({
  authenticator,
  accounts,
  password,
}: {
  authenticator: PasskeyAuthenticator;
  accounts: PasswordAccounts;
  password: string;
}): Promise<void> => {
  const encrypted = defaultAccountSecret(accounts);
  if (encrypted === undefined) {
    throw new CustomError(NO_PASSWORD);
  }
  const sessionNonce = getUserNonce();
  const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
  if (!sessionNonce || wrapped === null) {
    throw new CustomError(NOT_UNLOCKED);
  }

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
  // The prompt can stay open for a while. If the wallet changed meanwhile, the value would never
  // open; it is not kept.
  if (localStorage.getItem(WRAPPED_NONCE_KEY) !== wrapped || getUserNonce() !== sessionNonce) {
    forgetPasskey(authenticator, stored);
    throw new CustomError(KEY_MISMATCH);
  }
  // Another tab may have turned it on meanwhile; its passkey is no longer used.
  const previous = localStorage.getItem(PASSKEY_UNLOCK_KEY);
  localStorage.setItem(PASSKEY_UNLOCK_KEY, stored);
  if (previous !== null) {
    forgetPasskey(authenticator, previous);
  }
};

/**
 * Opens the session key with the passkey, after it has verified the user. A stored value that
 * will never open (another wallet's, changed, or of an unknown version) is removed before the
 * error is thrown on. A cancelled or refused prompt removes nothing, and nothing here touches the
 * count of wrong passwords.
 */
export const unlockWithPasskey = async (authenticator: PasskeyAuthenticator): Promise<string> => {
  const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
  if (stored === null) {
    throw new PasskeyUnlockError("unreadable");
  }
  try {
    const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
    if (wrapped === null) {
      throw new PasskeyUnlockError("unreadable");
    }
    return await openPasskeyUnlock({ authenticator, stored, binding: wrapped });
  } catch (error) {
    if (error instanceof PasskeyUnlockError && error.reason === "unreadable") {
      // Only the value that failed: one stored meanwhile by another tab stays.
      if (localStorage.getItem(PASSKEY_UNLOCK_KEY) === stored) {
        removePasskeyUnlock();
      }
      forgetPasskey(authenticator, stored);
    }
    throw error;
  }
};

/** Turns passkey unlock off in this browser. It needs no password. */
export const turnOffPasskeyUnlock = (authenticator: Pick<PasskeyAuthenticator, "forget">): void => {
  const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
  removePasskeyUnlock();
  if (stored !== null) {
    forgetPasskey(authenticator, stored);
  }
};
