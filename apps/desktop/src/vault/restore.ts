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

type Snapshot = readonly (readonly [string, string | null])[];

// Restore each key independently so one failed write does not prevent the others.
const putBack = (storage: VaultStorage, previous: Snapshot) => {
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

const replaceWallet = async (
  vault: RestoreVault,
  storage: VaultStorage,
  restore: () => Promise<void>
) => {
  let previous: Snapshot = [];
  try {
    vault.pause();
    previous = DESKTOP_KEYS.map(key => [key, storage.getItem(key)] as const);
    await restore();
  } catch (error) {
    putBack(storage, previous);
    vault.resume();
    throw error;
  }
};

/**
 * An encrypted backup file, sealed in memory as desktop records (`sealDesktopWallet`), replaces
 * the wallet stored here; the page then reloads to the lock screen, which says the backup is
 * restored. No plain text of the file reaches storage.
 */
export const restoreSealedWallet = (
  sealed: SealedDesktopWallet,
  vault: RestoreVault,
  storage: VaultStorage
) =>
  replaceWallet(vault, storage, async () => {
    storage.setItem(DESKTOP_ACCOUNTS_KEY, sealed[DESKTOP_ACCOUNTS_KEY]);
    try {
      const root = sealed[DESKTOP_ROOT_KEY];
      if (root === null) {
        storage.removeItem(DESKTOP_ROOT_KEY);
      } else {
        storage.setItem(DESKTOP_ROOT_KEY, root);
      }
    } catch (error) {
      // Free only the space used by the replacement. The old root is still intact.
      putBack(storage, [[DESKTOP_ACCOUNTS_KEY, null]]);
      throw error;
    }
    try {
      await vault.lock("restored");
    } catch (error) {
      // The original accounts may not fit beside the replacement settings.
      putBack(storage, [[DESKTOP_ROOT_KEY, null]]);
      throw error;
    }
  });

/**
 * A plain backup file of an earlier version is restored as it always was, as plain `persist:*`
 * records, after the desktop records of the wallet stored here are taken out. The page then
 * reloads, and the lock screen converts the restored wallet: it asks for its password, or for
 * one to be chosen when it has none.
 */
export const restorePlainBackup = (
  backup: Backup,
  vault: RestoreVault,
  storage: VaultStorage,
  reload?: () => void
) =>
  replaceWallet(vault, storage, async () => {
    for (const key of DESKTOP_KEYS) {
      storage.removeItem(key);
    }
    await reloadWithBackup(backup, null, reload);
  });
