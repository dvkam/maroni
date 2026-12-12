import { type EncryptedData } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { type StorePersistor } from "./persistor";
import { WEB_ACCOUNTS_KEY } from "./webLayout";

/**
 * The tabs of the web client share one stored wallet, and each unlocked tab holds the encrypted
 * seed phrases and secret keys in memory. Once one tab changes them (a new password, a seed phrase
 * or secret key added or removed), every other tab's copy is out of date: its persistor writes
 * nothing more (see `accountsSecretFields` and `SECRETS_RESTORE_WINDOW_MS` in ./persistor.ts for
 * exactly what that rules out), and the tab locks and reads the wallet again.
 *
 * The desktop and mobile apps have one window and never call `watchStoredSecrets`; for them the
 * functions here do nothing.
 */

const OUT_OF_DATE = "The wallet was changed in another tab. Unlock again to continue.";
const NOT_SAVED = "The new password could not be saved. Your password has not changed.";

/**
 * The secrets a password change in this browser stored last, as the accounts record holds them.
 * A tab that finds exactly these in storage knows that the password changed; anything else it
 * cannot tell from a restored backup or an added account.
 */
export const PASSWORD_CHANGE_KEY = "maroni:password-change:v1";

type Secrets = {
  readonly seedPhrases: Readonly<Record<string, EncryptedData | undefined>>;
  readonly secretKeys: Readonly<Record<string, EncryptedData | undefined>>;
};

// The two fields as the accounts record stores them (as plain JSON; see ./webLayout.ts).
const storedForm = ({ seedPhrases, secretKeys }: Secrets) =>
  JSON.stringify({
    seedPhrases: JSON.stringify(seedPhrases),
    secretKeys: JSON.stringify(secretKeys),
  });

let watched: StorePersistor | null = null;

/**
 * Throws in a tab whose stored secrets another tab has replaced. Its copy of them may still open
 * with a password that no longer opens the wallet, so no password is tried against it.
 * `withPasswordAttempt` calls this before every submission.
 */
export const assertSecretsCurrent = async (): Promise<void> => {
  if (watched !== null && (await watched.checkStoredSecrets()) === "superseded") {
    throw new CustomError(OUT_OF_DATE);
  }
};

/**
 * Writes `secrets`, which this tab now holds, and resolves once storage holds them. Throws when
 * it does not, because the write failed or another tab changed them first. Once they are stored
 * after a password change, the other tabs can tell that it was one.
 */
export const saveSecretsNow = async (secrets: Secrets): Promise<void> => {
  if (watched === null) {
    return;
  }
  // Recorded before the write, so that a tab that locks on hearing of the write already finds it.
  // It names exact secrets, so it tells nothing while storage does not hold them.
  const previous = localStorage.getItem(PASSWORD_CHANGE_KEY);
  try {
    localStorage.setItem(PASSWORD_CHANGE_KEY, storedForm(secrets));
  } catch {
    // Other tabs then say only that the wallet was changed.
  }
  await watched.flush();
  if ((await watched.checkStoredSecrets()) !== "saved") {
    try {
      if (previous === null) {
        localStorage.removeItem(PASSWORD_CHANGE_KEY);
      } else {
        localStorage.setItem(PASSWORD_CHANGE_KEY, previous);
      }
    } catch {
      // It names secrets that are not stored, so it is never taken for them.
    }
    throw new CustomError(NOT_SAVED);
  }
};

/**
 * Ties this tab to its persistor: checks the stored secrets whenever another tab writes the
 * accounts record, and when the tab comes back into view, and calls `onSuperseded` once when
 * another tab has replaced them, with whether changes of this tab were not written. The check
 * before every password use and before every write does not depend on these events. Returns a
 * function that stops all of it.
 */
export const watchStoredSecrets = (
  persistor: StorePersistor,
  onSuperseded: (lostChanges: boolean) => void
): (() => void) => {
  watched = persistor;
  const check = () => {
    // A failed read changes nothing; the next check, or the next write, reads again.
    persistor.checkStoredSecrets().catch(() => {});
  };
  const onStorage = (event: StorageEvent) => {
    // The key is null when another tab cleared the storage.
    if (event.key === null || event.key === WEB_ACCOUNTS_KEY) {
      check();
    }
  };
  let notified = false;
  const follow = () => {
    const { superseded, lostChanges } = persistor.getState();
    if (superseded && !notified) {
      notified = true;
      onSuperseded(lostChanges);
    }
  };
  window.addEventListener("storage", onStorage);
  // A tab that was frozen, or kept in the back/forward cache, gets no storage events meanwhile.
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  const unsubscribe = persistor.subscribe(follow);
  follow();
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
    unsubscribe();
    if (watched === persistor) {
      watched = null;
    }
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What another tab changed, for a tab that has to lock. It is a password change only when the
 * stored seed phrases and keys are exactly the ones a password change stored
 * (`PASSWORD_CHANGE_KEY`); anything else may be an account added or removed, or a backup
 * restored, and is called a change of the wallet.
 */
export const describeSecretsChange = (
  storedAccountsRecord: string | null,
  passwordChange: string | null
): "passwordChanged" | "walletChanged" => {
  try {
    const stored: unknown = JSON.parse(storedAccountsRecord ?? "null");
    const changed: unknown = JSON.parse(passwordChange ?? "null");
    if (
      isRecord(stored) &&
      isRecord(changed) &&
      typeof stored["seedPhrases"] === "string" &&
      typeof stored["secretKeys"] === "string" &&
      stored["seedPhrases"] === changed["seedPhrases"] &&
      stored["secretKeys"] === changed["secretKeys"]
    ) {
      return "passwordChanged";
    }
  } catch {
    // Not records this tab can compare.
  }
  return "walletChanged";
};
