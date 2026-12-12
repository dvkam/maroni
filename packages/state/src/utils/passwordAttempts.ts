import {
  ATTEMPT_WAITS,
  type AttemptLimiter,
  type AttemptStorage,
  type VaultAttemptState,
  WrongPasswordError,
  createAttemptLimiter,
  createKeyValueAttemptStorage,
  createMemoryAttemptStorage,
  isDecryptionError,
  runningWaitEnd,
  waitAfterFailures,
  withAttemptLimit,
} from "@maroni/crypto";

import { assertSecretsCurrent } from "../persistence/sharedSecrets";

let limiter: AttemptLimiter | undefined;

// The browser and the desktop app have localStorage. Where there is none the count is kept in
// memory, which a restart clears: an app in that position should call
// `configurePasswordAttemptStorage` when it starts.
const defaultStorage = (): AttemptStorage =>
  typeof localStorage === "undefined"
    ? createMemoryAttemptStorage()
    : // Looked up on each call rather than captured, so it is always the page's current one.
      createKeyValueAttemptStorage({
        getItem: key => localStorage.getItem(key),
        setItem: (key, value) => {
          localStorage.setItem(key, value);
        },
        removeItem: key => {
          localStorage.removeItem(key);
        },
      });

/** Sets where the count of wrong passwords is kept. The mobile app passes its device storage. */
export const configurePasswordAttemptStorage = (storage: AttemptStorage): void => {
  limiter = createAttemptLimiter(storage);
};

/**
 * Runs one thing the user does with their password: an unlock, a signature, a password change.
 *
 * It is refused while too many wrong passwords have been entered, and a wrong password counts
 * once here, however many seed phrases or keys it failed to decrypt. A refusal ends in a
 * `PasswordWaitError` and a wrong password in a `WrongPasswordError`; their messages say how
 * long the wait is, and are what the user reads wherever they typed the password.
 *
 * In a web tab whose secrets another tab has replaced, it is refused before the password is tried
 * (see ../persistence/sharedSecrets.ts).
 */
export const withPasswordAttempt = async <T>(submission: () => Promise<T>): Promise<T> => {
  // Not counted as a wrong password.
  await assertSecretsCurrent();
  limiter ??= createAttemptLimiter(defaultStorage());
  return withAttemptLimit(limiter, submission, isDecryptionError);
};

const NO_ATTEMPTS: VaultAttemptState = { failedCount: 0, lockedUntilMs: null };

/** Where the wrong passwords stand at a given moment. */
export type PasswordAttempts = {
  /** Wrong passwords in a row since the last right one. */
  readonly failedCount: number;
  /** When the running wait ends, or null when none is running. */
  readonly waitEndsAtMs: number | null;
  /** How many more wrong passwords in a row start a wait, and how long it is. */
  readonly nextWait: { readonly afterMoreFailures: number; readonly waitMs: number } | null;
};

// The first wrong password from now on that starts a wait. Every count from the lowest threshold
// up starts one, so looking that far ahead is enough.
const nextWaitAfter = (failedCount: number): PasswordAttempts["nextWait"] => {
  const lowestThreshold = Math.min(...ATTEMPT_WAITS.map(({ afterFailures }) => afterFailures));
  const lookAhead = Math.max(lowestThreshold - failedCount, 1);
  for (let more = 1; more <= lookAhead; more++) {
    const waitMs = waitAfterFailures(failedCount + more);
    if (waitMs > 0) {
      return { afterMoreFailures: more, waitMs };
    }
  }
  return null;
};

/**
 * Reads the count of wrong passwords and the running wait as they are at `nowMs`, for showing
 * them. It records nothing and refuses nothing. A count that cannot be read reads as none, as it
 * does for a submission.
 */
export const readPasswordAttempts = async (nowMs: number): Promise<PasswordAttempts> => {
  limiter ??= createAttemptLimiter(defaultStorage());
  const state = await limiter.getState().catch((): VaultAttemptState => NO_ATTEMPTS);
  return {
    failedCount: state.failedCount,
    waitEndsAtMs: runningWaitEnd(state, nowMs),
    nextWait: nextWaitAfter(state.failedCount),
  };
};

/**
 * Runs one submission of the password of a backup file, which is not the password of the wallet
 * stored here.
 *
 * It is neither counted nor refused during a wait: the count belongs to the stored wallet, and
 * whoever holds the file can try passwords against it offline, as fast as the key derivation
 * allows, so a wait in this form would only hold up its owner. A wrong password still ends in a
 * `WrongPasswordError`, which starts no wait.
 */
export const withBackupFilePassword = async <T>(submission: () => Promise<T>): Promise<T> => {
  try {
    return await submission();
  } catch (error) {
    if (isDecryptionError(error)) {
      throw new WrongPasswordError(null, Date.now(), error);
    }
    throw error;
  }
};
