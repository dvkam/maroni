import {
  type AttemptLimiter,
  type AttemptStorage,
  WrongPasswordError,
  createAttemptLimiter,
  createKeyValueAttemptStorage,
  createMemoryAttemptStorage,
  isDecryptionError,
  withAttemptLimit,
} from "@maroni/crypto";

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
 */
export const withPasswordAttempt = async <T>(submission: () => Promise<T>): Promise<T> => {
  limiter ??= createAttemptLimiter(defaultStorage());
  return withAttemptLimit(limiter, submission, isDecryptionError);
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
