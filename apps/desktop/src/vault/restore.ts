import {
  type Backup,
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  type SealedDesktopWallet,
  reloadWithBackup,
} from "@maroni/state";

import { type Vault, type VaultStorage } from "./vault";

/**
 * Restoring a backup file on the desktop (plan 4, S9). Whatever the file, the records of the
 * wallet it replaces are taken out of storage first and put back when anything fails; the copies
 * of records that could not be read (`<key>:unreadable`) are never touched.
 */

type RestoreVault = Pick<Vault, "pause" | "flush" | "resume" | "lock">;

const DESKTOP_KEYS = [DESKTOP_ACCOUNTS_KEY, DESKTOP_ROOT_KEY] as const;

// Puts back what the keys held before, a missing one as missing; each key on its own, so that
// one that cannot be written does not keep the others from being put back.
const putBack = (
  storage: VaultStorage,
  previous: readonly (readonly [string, string | null])[]
) => {
  for (const [key, value] of previous) {
    try {
      if (value === null) {
        storage.removeItem(key);
      } else {
        storage.setItem(key, value);
      }
    } catch {
      // The running wallet is still in the store, and writes this record again once resumed.
    }
  }
};

/**
 * An encrypted backup file, sealed in memory as desktop records (`sealDesktopWallet`), replaces
 * the wallet stored here; the page then reloads to the lock screen, which says the backup is
 * restored. No plain text of the file reaches storage.
 */
export const restoreSealedWallet = async (
  sealed: SealedDesktopWallet,
  vault: RestoreVault,
  storage: VaultStorage
) => {
  vault.pause();
  const previous = DESKTOP_KEYS.map(key => [key, storage.getItem(key)] as const);
  try {
    storage.setItem(DESKTOP_ACCOUNTS_KEY, sealed[DESKTOP_ACCOUNTS_KEY]);
    const root = sealed[DESKTOP_ROOT_KEY];
    if (root === null) {
      storage.removeItem(DESKTOP_ROOT_KEY);
    } else {
      storage.setItem(DESKTOP_ROOT_KEY, root);
    }
  } catch (error) {
    // Free the space first, in case the new records were what filled it.
    for (const key of DESKTOP_KEYS) {
      storage.removeItem(key);
    }
    putBack(storage, previous);
    vault.resume();
    throw error;
  }
  await vault.lock("restored");
};

/**
 * A plain backup file of an earlier version is restored as it always was, as plain `persist:*`
 * records, after the desktop records of the wallet stored here are taken out. The page then
 * reloads, and the lock screen converts the restored wallet: it asks for its password, or for
 * one to be chosen when it has none.
 */
export const restorePlainBackup = async (
  backup: Backup,
  vault: RestoreVault,
  storage: VaultStorage,
  reload?: () => void
) => {
  vault.pause();
  const previous = DESKTOP_KEYS.map(key => [key, storage.getItem(key)] as const);
  try {
    for (const key of DESKTOP_KEYS) {
      storage.removeItem(key);
    }
    await reloadWithBackup(backup, null, reload);
  } catch (error) {
    putBack(storage, previous);
    vault.resume();
    throw error;
  }
};
