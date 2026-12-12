import { type EncryptedData } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { type StorePersistor } from "./persistor";
import { WEB_ACCOUNTS_KEY } from "./webLayout";

/**
 * The tabs of the web client share one stored wallet, and each unlocked tab holds the encrypted
 * seed phrases and secret keys in memory. Once one tab changes them (a new password, a seed phrase
 * or secret key added or removed), every other tab's copy is out of date: its persistor writes nothing more (see
 * `accountsSecretFields` in ./persistor.ts), and the tab locks and reads the wallet again.
 *
 * The desktop and mobile apps have one window and never call `watchStoredSecrets`; for them the
 * functions here do nothing.
 */

const OUT_OF_DATE = "The wallet was changed in another tab. Unlock again to continue.";
const NOT_SAVED = "The new password could not be saved. Your password has not changed.";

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
 * Writes the secrets of this tab now and resolves once storage holds them. Throws when it does
 * not, for example because the write failed or another tab changed them first.
 */
export const saveSecretsNow = async (): Promise<void> => {
  if (watched === null) {
    return;
  }
  await watched.flush();
  if ((await watched.checkStoredSecrets()) !== "saved") {
    throw new CustomError(NOT_SAVED);
  }
};

/**
 * Ties this tab to its persistor: checks the stored secrets whenever another tab writes the
 * accounts record, and when the tab comes back into view, and calls `onSuperseded` once when
 * another tab has replaced them. The check before every password use and before every write
 * does not depend on these events. Returns a function that stops all of it.
 */
export const watchStoredSecrets = (
  persistor: StorePersistor,
  onSuperseded: () => void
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
    if (persistor.getState().superseded && !notified) {
      notified = true;
      onSuperseded();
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

type Secrets = {
  readonly seedPhrases: Readonly<Record<string, EncryptedData | undefined>>;
  readonly secretKeys: Readonly<Record<string, EncryptedData | undefined>>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const keysOfField = (record: Record<string, unknown>, field: string): string[] | null => {
  const text = record[field];
  if (typeof text !== "string") {
    return null;
  }
  const parsed: unknown = JSON.parse(text);
  return isRecord(parsed) ? Object.keys(parsed).toSorted() : null;
};

const sameKeys = (held: Readonly<Record<string, unknown>>, stored: string[] | null) =>
  stored !== null && JSON.stringify(Object.keys(held).toSorted()) === JSON.stringify(stored);

/**
 * What another tab changed, judged from the secrets this tab holds and the stored accounts
 * record: the same seed phrases and keys under new encryption are a password change; anything
 * else (one added or removed, or the wallet gone) is a change of the wallet.
 */
export const describeSecretsChange = (
  held: Secrets,
  storedAccountsRecord: string | null
): "passwordChanged" | "walletChanged" => {
  try {
    const stored: unknown = JSON.parse(storedAccountsRecord ?? "null");
    if (
      isRecord(stored) &&
      sameKeys(held.seedPhrases, keysOfField(stored, "seedPhrases")) &&
      sameKeys(held.secretKeys, keysOfField(stored, "secretKeys"))
    ) {
      return "passwordChanged";
    }
  } catch {
    // Not a record this tab can compare with.
  }
  return "walletChanged";
};
