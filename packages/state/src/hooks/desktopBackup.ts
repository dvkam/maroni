import { decrypt } from "@maroni/crypto";

import { type Backup, saveBackupFile } from "./backup";
import { invalidBackupFile } from "./invalidBackupFile";
import { VERSION } from "../migrations";
import { sealPlainRecord } from "../persistence/desktopConversion";
import {
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  STORAGE_KEY_FIELD,
  desktopLayout,
  passwordCheckIn,
} from "../persistence/desktopLayout";
import { METADATA_FIELD } from "../persistence/persistor";
import { createStorageKey, wrapStorageKey } from "../persistence/storageKey";
import { LEGACY_ACCOUNTS_KEY, LEGACY_ROOT_KEY } from "../persistence/webLayout";
import { ACCOUNTS_FIELDS_KEPT_IN_MEMORY, PERSISTED_ROOT_SLICES, type RootState } from "../reducer";
import { useMaroniStore } from "../storeContext";
import { NONCE_NAME } from "../utils/localEncryptionKey";

/**
 * Backups of the desktop app's encrypted wallet: a backup file made from the store rather than
 * from storage, and a staged backup sealed as desktop records. Kept apart from ./backup.ts, which
 * the web client loads, so that nothing desktop-only is imported there.
 */

// A record in the plain layout, as the persistor writes it (persistence/persistor.ts): each
// field as JSON, fields without a value left out, the version marker last.
const plainRecordText = (values: Readonly<Record<string, unknown>>): string => {
  const fields: Record<string, string> = {};
  for (const [field, value] of Object.entries(values)) {
    if (value !== undefined) {
      fields[field] = JSON.stringify(value);
    }
  }
  fields[METADATA_FIELD] = JSON.stringify({ version: VERSION, rehydrated: true });
  return JSON.stringify(fields);
};

// Fields of the accounts slice that never go into a backup file: the password, and the desktop
// wallet's wrapped key, which belongs to this computer's storage and to no file.
const ACCOUNTS_FIELDS_NOT_BACKED_UP: ReadonlySet<string> = new Set([
  ...ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  STORAGE_KEY_FIELD,
]);

/**
 * The text of a plain backup file made from the store rather than from storage, for a wallet
 * whose storage is encrypted (the desktop app's): the same keys and record format as the file a
 * desktop version with plain storage saved, so every version that reads those reads it. It holds
 * neither the password nor the wrapped storage key.
 */
export const serializeStoreBackup = (state: RootState): string => {
  const accounts = Object.fromEntries(
    Object.entries(state.accounts).filter(([field]) => !ACCOUNTS_FIELDS_NOT_BACKED_UP.has(field))
  );
  const root = Object.fromEntries(PERSISTED_ROOT_SLICES.map(slice => [slice, state[slice]]));
  const backup: Backup = {
    [LEGACY_ACCOUNTS_KEY]: plainRecordText(accounts),
    [LEGACY_ROOT_KEY]: plainRecordText(root),
    [NONCE_NAME]: null,
  };
  return JSON.stringify(backup);
};

/** The desktop records of a staged wallet, sealed by `sealDesktopWallet`. */
export type SealedDesktopWallet = {
  readonly [DESKTOP_ACCOUNTS_KEY]: string;
  readonly [DESKTOP_ROOT_KEY]: string | null;
};

/**
 * Seals a wallet staged from a backup file (`prepareDesktopBackup`) as desktop records, under a
 * new storage key wrapped with `password`, all in memory: it reads and writes no storage, so the
 * plain text of the file never reaches it. The password must open the wallet's first well-formed
 * seed phrase or secret key, if it has any, so that one password opens all of the wallet; one that
 * does not ends in `DECRYPTION_ERROR`, counted nowhere.
 */
export const sealDesktopWallet = async (
  staged: Backup,
  password: string
): Promise<SealedDesktopWallet> => {
  const accounts = staged[LEGACY_ACCOUNTS_KEY];
  const root = staged[LEGACY_ROOT_KEY];
  if (typeof accounts !== "string") {
    throw invalidBackupFile();
  }
  const passwordCheck = passwordCheckIn(accounts);
  if (passwordCheck !== null) {
    await decrypt(passwordCheck, password);
  }
  const key = createStorageKey();
  const layout = desktopLayout(key);
  const wrappedKey = await wrapStorageKey(key, password);
  const sealedAccounts = await sealPlainRecord(layout.accounts, accounts, {
    [STORAGE_KEY_FIELD]: wrappedKey,
  });
  const sealedRoot =
    typeof root === "string" ? (await sealPlainRecord(layout.root, root)).text : null;
  return { [DESKTOP_ACCOUNTS_KEY]: sealedAccounts.text, [DESKTOP_ROOT_KEY]: sealedRoot };
};

/**
 * Saves a backup file made from the store (`serializeStoreBackup`), encrypted as a whole with the
 * password passed to the function it returns, like `useDownloadBackupFile({ encrypted: true })`.
 * For an app whose storage is encrypted, where the storage entries are no backup.
 */
export const useDownloadStoreBackupFile = () => {
  const store = useMaroniStore();
  return async (password: string) => {
    const plainText = serializeStoreBackup(store.getState());
    const { encryptBackupFile } = await import("./encryptedBackupFile");
    saveBackupFile(await encryptBackupFile(plainText, password));
  };
};
