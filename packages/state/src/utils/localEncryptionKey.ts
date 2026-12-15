import { CustomError } from "@maroni/utils";

import { isEnvelope, unwrapNonce, wrapNonce } from "../persistence/cryptoEnvelope";
import { removePasskeyUnlock } from "./passkeyUnlockStorage";
import { decryptLegacyAes } from "../persistence/legacyUmamiBackup";
import { WEB_ROOT_KEY } from "../persistence/webLayout";

/**
 * The "nonce" is the random key the web client's stored state is encrypted with.
 *
 * - While a tab is unlocked it sits in sessionStorage under `NONCE_NAME`.
 * - In localStorage it is kept wrapped with the decrypted seed phrase or secret key of the
 *   default account (the "secret" below), under `WRAPPED_NONCE_KEY`.
 * - Older versions and Umami kept it under `NONCE_NAME` in localStorage too, wrapped with
 *   crypto-js. That copy is still read and is replaced by the new one on the first unlock.
 */
export const NONCE_NAME = "user_requirements_nonce";
export const WRAPPED_NONCE_KEY = "maroni:nonce:v1";

const WRONG_SECRET =
  "This wallet's saved data could not be unlocked. Log in with the account it was set up with, or reset the wallet.";

export const getUserNonce = (): string | null => sessionStorage.getItem(NONCE_NAME) ?? "";

/** Whether a wallet has been set up in this browser. */
export const hasStoredNonce = (): boolean =>
  Boolean(localStorage.getItem(WRAPPED_NONCE_KEY) ?? localStorage.getItem(NONCE_NAME));

/** Unwraps a nonce in either format. Null when the secret does not fit. */
export const decryptBackupNonce = async (
  wrappedNonce: string,
  secret: string
): Promise<string | null> => {
  if (!isEnvelope(wrappedNonce)) {
    return decryptLegacyAes(wrappedNonce, secret);
  }
  try {
    return await unwrapNonce(wrappedNonce, secret);
  } catch {
    return null;
  }
};

const createNonce = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

// Stores the nonce wrapped with the secret, after checking that it can be unwrapped again.
const storeWrapped = async (nonce: string, secret: string): Promise<string> => {
  const wrapped = await wrapNonce(nonce, secret);
  if ((await unwrapNonce(wrapped, secret)) !== nonce) {
    throw new Error("The wrapped nonce does not unwrap to the nonce.");
  }
  localStorage.setItem(WRAPPED_NONCE_KEY, wrapped);
  if (localStorage.getItem(WRAPPED_NONCE_KEY) !== wrapped) {
    throw new CustomError(
      "The wallet could not be saved. Allow this browser to store data and retry."
    );
  }
  // A passkey unlock left from before belongs to another key; it would never open again.
  removePasskeyUnlock();
  return wrapped;
};

/**
 * Returns the nonce for this tab, unwrapping the stored one with `secret`, or creating one
 * when this browser has none yet.
 *
 * A stored nonce is never replaced: when it exists and `secret` does not unwrap it, this
 * throws. Replacing it would make everything encrypted with it unreadable for good.
 */
export const unlockOrCreateUserNonce = async (secret: string): Promise<string> => {
  const unlocked = getUserNonce();
  if (unlocked) {
    return unlocked;
  }
  return (await unlockOrCreateUserNonceWithWrap(secret)).nonce;
};

/**
 * Returns the stored wrapper verified by this unlock, without decrypting it a second time.
 *
 * With `replaceUnopenable`, for a browser that stores no accounts record, a stored nonce that
 * `secret` does not open is replaced by a new one, and the root record encrypted with it goes.
 */
export const unlockOrCreateUserNonceWithWrap = async (
  secret: string,
  { replaceUnopenable = false }: { replaceUnopenable?: boolean } = {}
): Promise<{ nonce: string; wrappedNonce: string }> => {
  const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
  const legacy = localStorage.getItem(NONCE_NAME);
  // The stored nonce, as this secret opens it: null when it does not, undefined when none is stored.
  let opened: string | null | undefined;
  if (wrapped) {
    opened = await unwrapNonce(wrapped, secret).catch(() => null);
  } else if (legacy) {
    opened = await decryptLegacyAes(legacy, secret);
  }
  if (opened === null && !replaceUnopenable) {
    throw new CustomError(WRONG_SECRET);
  }
  let nonce: string;
  let wrappedNonce: string;
  if (wrapped && opened) {
    nonce = opened;
    wrappedNonce = wrapped;
  } else {
    nonce = opened ?? createNonce();
    wrappedNonce = await storeWrapped(nonce, secret);
    localStorage.removeItem(NONCE_NAME);
    if (opened === null) {
      localStorage.removeItem(WEB_ROOT_KEY);
    }
  }

  sessionStorage.setItem(NONCE_NAME, nonce);
  return { nonce, wrappedNonce };
};
