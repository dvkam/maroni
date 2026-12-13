import { PasskeyUnlockError } from "@maroni/crypto";
import {
  NONCE_NAME,
  PasskeyUnlockTurnedOffError,
  enablePasskeyUnlock,
  unlockWithPasskey,
} from "@maroni/state";

import { browserPasskeyAuthenticator } from "./passkeyAuthenticator";
import { canUsePasskeys } from "./passkeySupport";
import { persistor } from "./persistor";
import { openUnlockedWallet, store } from "./store";

/**
 * Passkey unlock in the web app. The lock screen and the Security menu load this file when it is
 * needed (./loadPasskeyUnlock.ts), so none of it is part of the first page load.
 */

// Read on each call: `persistor` is set by whichever unlock finishes first.
const isWalletOpen = () => persistor !== null;

/**
 * Whether passkey unlock can be offered here. The browser can rule PRF out in advance; that it
 * works is only known once a passkey is created.
 */
export const isPasskeyUnlockSupported = async (): Promise<boolean> => {
  if (!canUsePasskeys()) {
    return false;
  }
  const getCapabilities: unknown = Reflect.get(PublicKeyCredential, "getClientCapabilities");
  if (typeof getCapabilities !== "function") {
    return true;
  }
  try {
    const capabilities: unknown = await getCapabilities.call(PublicKeyCredential);
    return !(
      typeof capabilities === "object" &&
      capabilities !== null &&
      Reflect.get(capabilities, "extension:prf") === false
    );
  } catch {
    return true;
  }
};

/** What the user reads when a passkey unlock did not go through. */
export const passkeyFailureMessage = (error: unknown): string => {
  if (error instanceof PasskeyUnlockTurnedOffError) {
    return "Passkey unlock was turned off in this browser. Use your password.";
  }
  if (!(error instanceof PasskeyUnlockError)) {
    return "Passkey unlock didn't work. Use your password.";
  }
  switch (error.reason) {
    case "cancelled":
      return "The passkey prompt closed. Use your password, or try the passkey again.";
    case "notVerified":
      return "Your passkey didn't check your fingerprint, face or PIN. Use your password.";
    case "unreadable":
      return "Passkey unlock no longer works in this browser and is now off. Use your password.";
    case "noPrf":
    case "unsupported":
    case "failed":
      return "Your passkey couldn't unlock Maroni. Use your password.";
  }
};

/** The same, for turning it on: nothing changed, and the password still unlocks. */
export const passkeySetupFailureMessage = (error: unknown): string => {
  if (!(error instanceof PasskeyUnlockError)) {
    return error instanceof Error ? error.message : "Passkey unlock could not be turned on.";
  }
  switch (error.reason) {
    case "cancelled":
      return "The passkey prompt closed. Passkey unlock stays off.";
    case "notVerified":
      return "The passkey didn't check your fingerprint, face or PIN, so passkey unlock stays off.";
    case "noPrf":
    case "unsupported":
      return "This browser or this passkey can't do passkey unlock, so it stays off.";
    case "unreadable":
    case "failed":
      return "The passkey didn't answer as expected. Passkey unlock stays off.";
  }
};

/**
 * Unlocks this tab with the passkey and opens the wallet exactly as the password does: it joins
 * or starts the session of every tab and locks after the same time without use. Throws what
 * `unlockWithPasskey` or `openUnlockedWallet` throws; the tab stays locked then.
 */
export const unlockTabWithPasskey = async (): Promise<void> => {
  if (isWalletOpen()) {
    return;
  }
  const nonce = await unlockWithPasskey(browserPasskeyAuthenticator);
  // The password may have unlocked the tab while the prompt was open.
  if (isWalletOpen()) {
    return;
  }
  try {
    sessionStorage.setItem(NONCE_NAME, nonce);
    openUnlockedWallet(nonce);
  } catch (error) {
    sessionStorage.removeItem(NONCE_NAME);
    store.dispatch({ type: "RESET_ALL" });
    throw error;
  }
};

/** For the lock screen: unlocks this tab with the passkey, or says why it did not. */
export const tryUnlockTabWithPasskey = async (): Promise<string | null> => {
  try {
    await unlockTabWithPasskey();
    return null;
  } catch (error) {
    return passkeyFailureMessage(error);
  }
};

/**
 * Turns passkey unlock on for the wallet open in this tab, checking the password against the
 * stored wallet. A wrong password throws the error the password field shows (`isPasswordError`
 * in @maroni/state).
 */
export const turnOnPasskeyUnlock = async (password: string): Promise<void> =>
  enablePasskeyUnlock({ authenticator: browserPasskeyAuthenticator, password });
