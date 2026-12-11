/**
 * The one entry passkey unlock keeps in this browser (./passkeyUnlock.ts says what is in it).
 *
 * This file stays small: the lock screen reads it before any other code of passkey unlock is
 * loaded, and every path that replaces the wallet or its key, or that locks on purpose, removes the
 * entry through it. The entry is never part of a backup file.
 */
export const PASSKEY_UNLOCK_KEY = "maroni:passkey-unlock:v1";

/**
 * Changes to a new random value whenever the entry is written or removed, by any tab. Turning
 * passkey unlock on reads it before the passkey prompt and again after it, so a removal that
 * happened in between (Lock Maroni or a password change in another tab) is never undone.
 */
export const PASSKEY_UNLOCK_GENERATION_KEY = "maroni:passkey-unlock:generation";

const hasStorage = () => typeof localStorage !== "undefined";

/** Whether passkey unlock is set up in this browser. */
export const hasPasskeyUnlock = (): boolean => {
  try {
    return hasStorage() && localStorage.getItem(PASSKEY_UNLOCK_KEY) !== null;
  } catch {
    return false;
  }
};

/** The current generation of the entry; see `PASSKEY_UNLOCK_GENERATION_KEY`. */
export const readPasskeyUnlockGeneration = (): string | null =>
  hasStorage() ? localStorage.getItem(PASSKEY_UNLOCK_GENERATION_KEY) : null;

const newGeneration = () => {
  const random = crypto.getRandomValues(new Uint8Array(8));
  localStorage.setItem(
    PASSKEY_UNLOCK_GENERATION_KEY,
    Array.from(random, byte => byte.toString(16).padStart(2, "0")).join("")
  );
};

/** Stores a new entry and starts a new generation. */
export const writePasskeyUnlock = (stored: string): void => {
  localStorage.setItem(PASSKEY_UNLOCK_KEY, stored);
  newGeneration();
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Tells the passkey manager, where the browser has the signal API for it, that the passkey of a
 * removed entry is no longer used; it may then hide or delete it. Nothing waits for it and nothing
 * depends on it: a browser without the API keeps the passkey.
 */
export const signalPasskeyUnused = (stored: string | null): void => {
  if (stored === null) {
    return;
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    const credentialId = isRecord(parsed) ? parsed["credentialId"] : undefined;
    const credentials: unknown = Reflect.get(globalThis, "PublicKeyCredential");
    const signal: unknown =
      typeof credentials === "function" || isRecord(credentials)
        ? Reflect.get(credentials, "signalUnknownCredential")
        : undefined;
    if (typeof credentialId !== "string" || typeof signal !== "function") {
      return;
    }
    // The stored credential id is base64url already, as the API takes it. The relying party is
    // the page's own domain, the default the passkey was created with.
    const sent: unknown = signal.call(credentials, {
      rpId: window.location.hostname,
      credentialId,
    });
    if (sent instanceof Promise) {
      void sent.catch(() => undefined);
    }
  } catch {
    // The passkey stays in the passkey manager.
  }
};

/**
 * Turns passkey unlock off in this browser until it is turned on again with the password. The
 * entry goes first; the passkey manager is told afterwards, without waiting, so this never holds
 * up a lock, a sign-out or a reset.
 */
export const removePasskeyUnlock = (): void => {
  if (!hasStorage()) {
    return;
  }
  const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
  localStorage.removeItem(PASSKEY_UNLOCK_KEY);
  newGeneration();
  signalPasskeyUnused(stored);
};
