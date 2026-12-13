import { decrypt } from "@maroni/crypto";
import { type IDP } from "@maroni/social-auth";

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
import { createMemoryQueryStorage } from "../queries/storage";
import { ACCOUNTS_FIELDS_KEPT_IN_MEMORY, PERSISTED_ROOT_SLICES, type RootState } from "../reducer";
import { type AccountsState } from "../slices";
import {
  LEGACY_ACCOUNTS_KEY,
  LEGACY_ROOT_KEY,
  WEB_ACCOUNTS_KEY,
  WEB_ROOT_KEY,
} from "../persistence/webLayout";
import { initializePersistence, makePersistedStore, makeStore, persistStore } from "../store";
import { useMaroniStore } from "../storeContext";
import { NONCE_NAME, WRAPPED_NONCE_KEY, decryptBackupNonce } from "../utils/localEncryptionKey";
import { removePasskeyUnlock } from "../utils/passkeyUnlockStorage";

// A backup file is a copy of the storage entries a wallet lives in. Desktop, Umami and older
// web versions use the first three; the web client now uses the last three.
const BACKUP_KEYS = [
  LEGACY_ACCOUNTS_KEY,
  LEGACY_ROOT_KEY,
  NONCE_NAME,
  WEB_ACCOUNTS_KEY,
  WEB_ROOT_KEY,
  WRAPPED_NONCE_KEY,
] as const;

type BackupKey = (typeof BACKUP_KEYS)[number];

export type Backup = Partial<Record<BackupKey, string | null>>;

export type AccountsBackup = Record<keyof AccountsState, string>;

export type BackupCredentials = Pick<AccountsBackup, "seedPhrases" | "secretKeys">;

export type BackupLoginAccount =
  | { type: "mnemonic"; seedFingerPrint: string }
  | { type: "secret_key"; address: { pkh: string } }
  | { type: "social"; idp: IDP; address: { pkh: string } }
  | { type: "ledger" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const invalidBackup = invalidBackupFile;

const parseBackupJson = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    throw invalidBackup();
  }
};

const isIdp = (value: unknown): value is IDP =>
  value === "google" ||
  value === "email" ||
  value === "reddit" ||
  value === "facebook" ||
  value === "twitter" ||
  value === "apple";

const parseDefaultAccount = (serialized: unknown): BackupLoginAccount => {
  const account = typeof serialized === "string" ? parseBackupJson(serialized) : undefined;
  if (!isRecord(account)) {
    throw invalidBackup();
  }

  const { type, seedFingerPrint, address, idp } = account;
  switch (type) {
    case "mnemonic":
      if (typeof seedFingerPrint === "string") {
        return { type, seedFingerPrint };
      }
      break;
    case "secret_key":
      if (isRecord(address) && typeof address["pkh"] === "string") {
        return { type, address: { pkh: address["pkh"] } };
      }
      break;
    case "social":
      if (isRecord(address) && typeof address["pkh"] === "string" && isIdp(idp)) {
        return { type, idp, address: { pkh: address["pkh"] } };
      }
      break;
    case "ledger":
      return { type };
  }
  throw invalidBackup();
};

const parseBackup = (value: unknown) => {
  if (!isRecord(value)) {
    throw invalidBackup();
  }
  // The three original keys are always listed; the web client's own only where the file has them.
  const backup: Backup = {
    [LEGACY_ACCOUNTS_KEY]: null,
    [LEGACY_ROOT_KEY]: null,
    [NONCE_NAME]: null,
  };
  for (const key of BACKUP_KEYS) {
    const entry = value[key] ?? null;
    if (entry === null) {
      continue;
    }
    if (typeof entry !== "string") {
      throw invalidBackup();
    }
    backup[key] = entry;
  }
  for (const key of [LEGACY_ROOT_KEY, WEB_ROOT_KEY] as const) {
    const root = backup[key];
    if (typeof root === "string" && !isRecord(parseBackupJson(root))) {
      throw invalidBackup();
    }
  }
  const accounts = backup[WEB_ACCOUNTS_KEY] ?? backup[LEGACY_ACCOUNTS_KEY];
  if (typeof accounts !== "string") {
    throw invalidBackup();
  }
  const parsedAccounts = parseBackupJson(accounts);
  if (!isRecord(parsedAccounts)) {
    throw invalidBackup();
  }
  return { backup, parsedAccounts };
};

export const parseBackupFile = (text: string) => {
  const { backup, parsedAccounts } = parseBackup(parseBackupJson(text));
  return {
    backup,
    defaultAccount: parseDefaultAccount(parsedAccounts["defaultAccount"]),
    credentials: {
      seedPhrases:
        typeof parsedAccounts["seedPhrases"] === "string" ? parsedAccounts["seedPhrases"] : "{}",
      secretKeys:
        typeof parsedAccounts["secretKeys"] === "string" ? parsedAccounts["secretKeys"] : "{}",
    } satisfies BackupCredentials,
  };
};

const isOptionalString = (value: unknown) => value === undefined || typeof value === "string";

const isSignerCurve = (value: unknown) =>
  value === "ed25519" || value === "secp256k1" || value === "p256" || value === "bip25519";

const isRestorableAccount = (value: unknown): boolean => {
  if (!isRecord(value)) {
    return false;
  }
  const {
    address,
    type,
    label,
    pk,
    curve,
    derivationPath,
    seedFingerPrint,
    idp,
    backedUpAt,
    signInIdentity,
  } = value;
  if (
    !isRecord(address) ||
    address["type"] !== "implicit" ||
    typeof address["pkh"] !== "string" ||
    address["pkh"] === "" ||
    typeof label !== "string" ||
    typeof pk !== "string"
  ) {
    return false;
  }

  switch (type) {
    case "mnemonic":
      return (
        isSignerCurve(curve) &&
        typeof derivationPath === "string" &&
        typeof seedFingerPrint === "string"
      );
    case "ledger":
      return isSignerCurve(curve) && typeof derivationPath === "string";
    case "social":
      // Both are optional: older backups have neither.
      return isIdp(idp) && isOptionalString(backedUpAt) && isOptionalString(signInIdentity);
    case "secret_key":
      return isSignerCurve(curve) || curve === "bls" || curve === "mldsa44";
    default:
      return false;
  }
};

// What this file needs from a persistor.
type RunningPersistor = {
  getState: () => { bootstrapped: boolean };
  subscribe: (listener: () => void) => () => void;
  flush: () => Promise<unknown>;
  pause: () => void;
  persist: () => void;
};

const waitForRehydration = async (persistor: RunningPersistor): Promise<void> => {
  if (persistor.getState().bootstrapped) {
    return;
  }
  return new Promise(resolve => {
    const unsubscribe = persistor.subscribe(() => {
      if (persistor.getState().bootstrapped) {
        unsubscribe();
        resolve();
      }
    });
  });
};

const stageBackup = async (backup: Backup, nonce?: string): Promise<Backup> => {
  // The plain layout (desktop) is read and written under the same keys. A web backup may be
  // in either layout and always leaves here in the current one.
  const [accountsKey, rootKey] =
    nonce === undefined
      ? ([LEGACY_ACCOUNTS_KEY, LEGACY_ROOT_KEY] as const)
      : ([WEB_ACCOUNTS_KEY, WEB_ROOT_KEY] as const);

  const storage = createMemoryQueryStorage();
  for (const key of [LEGACY_ACCOUNTS_KEY, WEB_ACCOUNTS_KEY] as const) {
    const accounts = backup[key];
    if (typeof accounts === "string") {
      await storage.setItem(key, accounts);
    }
  }
  for (const key of [LEGACY_ROOT_KEY, WEB_ROOT_KEY] as const) {
    const serializedRoot = backup[key];
    if (typeof serializedRoot !== "string") {
      continue;
    }
    const root = parseBackupJson(serializedRoot);
    if (!isRecord(root)) {
      throw invalidBackup();
    }
    if (Object.keys(root).length > 0) {
      await storage.setItem(key, serializedRoot);
    }
  }
  const rehydration = { failed: false };
  const recordRestoreError = () => {
    rehydration.failed = true;
  };

  const { store, persistor } = ((): {
    store: { getState: () => { accounts: unknown } };
    persistor: RunningPersistor;
  } => {
    if (nonce === undefined) {
      const desktopStore = makePersistedStore(storage, recordRestoreError);
      return { store: desktopStore, persistor: persistStore(desktopStore) };
    }
    const webStore = makeStore();
    return {
      store: webStore,
      ...initializePersistence(webStore, nonce, storage, recordRestoreError),
    };
  })();

  try {
    await waitForRehydration(persistor);
    if (rehydration.failed) {
      throw invalidBackup();
    }
    const accounts: unknown = store.getState().accounts;
    if (!isRecord(accounts)) {
      throw invalidBackup();
    }
    const { defaultAccount, items } = accounts;
    const hasDefaultAccount = defaultAccount !== null && defaultAccount !== undefined;
    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      !items.every(isRestorableAccount) ||
      (hasDefaultAccount && !isRestorableAccount(defaultAccount)) ||
      (nonce !== undefined && !hasDefaultAccount)
    ) {
      throw invalidBackup();
    }

    // Serialize the already migrated state so startup reads the validated version.
    await persistor.flush();
    const stagedAccounts = await storage.getItem(accountsKey);
    if (stagedAccounts === null) {
      throw invalidBackup();
    }
    // Every key is listed, so that restoring removes what the backup does not have.
    const staged: Backup = {
      [LEGACY_ACCOUNTS_KEY]: null,
      [LEGACY_ROOT_KEY]: null,
      [WEB_ACCOUNTS_KEY]: null,
      [WEB_ROOT_KEY]: null,
      [NONCE_NAME]: backup[NONCE_NAME] ?? null,
      [WRAPPED_NONCE_KEY]: backup[WRAPPED_NONCE_KEY] ?? null,
    };
    staged[accountsKey] = stagedAccounts;
    staged[rootKey] = await storage.getItem(rootKey);
    return staged;
  } finally {
    persistor.pause();
  }
};

export const prepareDesktopBackup = async (text: string): Promise<Backup> =>
  stageBackup(parseBackup(parseBackupJson(text)).backup);

export const prepareWebBackup = async (backup: Backup, key: string) => {
  const wrappedNonce = backup[WRAPPED_NONCE_KEY] ?? backup[NONCE_NAME] ?? null;
  const nonce = wrappedNonce === null ? null : await decryptBackupNonce(wrappedNonce, key);
  if (nonce === null) {
    throw invalidBackup();
  }
  return { backup: await stageBackup(backup, nonce), nonce };
};

const writeBackupEntry = ([key, value]: readonly [string, string | null]) => {
  if (value === null) {
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, value);
  }
};

const restoreBackupFile = (backup: Backup, reload: () => void) => {
  const entries = BACKUP_KEYS.map(key => [key, backup[key] ?? null] as const);
  const previous = entries.map(([key]) => [key, localStorage.getItem(key)] as const);
  const writtenKeys = new Set<string>();

  try {
    for (const entry of entries) {
      writeBackupEntry(entry);
      writtenKeys.add(entry[0]);
    }
    // A backup never holds passkey unlock, and the one stored here opens the key the backup
    // replaces, so it goes once every entry is written. When a write fails before that, the old
    // wallet is put back and its passkey unlock, which still fits it, stays; when the reload
    // fails after it, passkey unlock stays off.
    removePasskeyUnlock();
    reload();
  } catch (error) {
    // Free space before restoring the old values in case the new backup exceeded the quota.
    for (const key of writtenKeys) {
      localStorage.removeItem(key);
    }
    previous.filter(([key]) => writtenKeys.has(key)).forEach(writeBackupEntry);
    throw error;
  }
};

export const reloadWithBackup = async (
  backup: Backup,
  persistor: Pick<RunningPersistor, "pause" | "flush" | "persist"> | null,
  reload: () => void = () => window.location.reload()
) => {
  persistor?.pause();
  try {
    await persistor?.flush();
    restoreBackupFile(backup, reload);
  } catch (error) {
    persistor?.persist();
    throw error;
  }
};

// The text of a plain backup file: the storage entries a wallet lives in, as they are.
const readBackupStorage = () => {
  const storage: Backup = {
    [LEGACY_ACCOUNTS_KEY]: localStorage.getItem(LEGACY_ACCOUNTS_KEY),
    [LEGACY_ROOT_KEY]: localStorage.getItem(LEGACY_ROOT_KEY),
    [NONCE_NAME]: localStorage.getItem(NONCE_NAME),
  };
  // The web client's own layout, listed only where it is in use.
  for (const key of [WEB_ACCOUNTS_KEY, WEB_ROOT_KEY, WRAPPED_NONCE_KEY] as const) {
    const value = localStorage.getItem(key);
    if (value !== null) {
      storage[key] = value;
    }
  }

  return JSON.stringify(storage);
};

const saveBackupFile = (text: string) => {
  const link = document.createElement("a");

  const currentDate = new Date().toISOString().slice(0, 10);
  link.href = `data:text/json;charset=utf-8,${encodeURIComponent(text)}`;
  link.download = `MaroniBackup_${currentDate}.json`;

  link.click();
};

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
 * plain text of the file never reaches it. The password must open the wallet's seed phrases and
 * secret keys, if it has any, so that one password opens all of the wallet; one that does not
 * ends in `DECRYPTION_ERROR`, counted nowhere.
 */
export const sealDesktopWallet = async (
  staged: Backup,
  password: string
): Promise<SealedDesktopWallet> => {
  const accounts = staged[LEGACY_ACCOUNTS_KEY];
  const root = staged[LEGACY_ROOT_KEY];
  if (typeof accounts !== "string") {
    throw invalidBackup();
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

/**
 * Saves a backup file. With `{ encrypted: true }` the file is the plain one encrypted as a whole
 * with the password passed to the function it returns (./encryptedBackupFile.ts); the password is
 * used for that and kept nowhere. The encryption is loaded only then, so that an app that never
 * asks for it does not load it.
 */
export function useDownloadBackupFile(options: {
  readonly encrypted: true;
}): (password: string) => Promise<void>;
export function useDownloadBackupFile(): () => void;
export function useDownloadBackupFile(options?: { readonly encrypted: true }) {
  if (options?.encrypted === true) {
    return async (password: string) => {
      const plainText = readBackupStorage();
      const { encryptBackupFile } = await import("./encryptedBackupFile");
      saveBackupFile(await encryptBackupFile(plainText, password));
    };
  }
  return () => saveBackupFile(readBackupStorage());
}
