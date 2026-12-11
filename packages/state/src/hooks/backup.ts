import { type IDP } from "@maroni/social-auth";
import { CustomError } from "@maroni/utils";
import { createMemoryQueryStorage } from "../queries/storage";
import { type AccountsState } from "../slices";
import { initializePersistence, makePersistedStore, makeStore, persistStore } from "../store";
import { decryptBackupNonce } from "../utils/localEncryptionKey";

export type Backup = {
  "persist:accounts": string;
  "persist:root": string | null;
  user_requirements_nonce: string | null;
};

export type AccountsBackup = Record<keyof AccountsState, string>;

export type BackupCredentials = Pick<AccountsBackup, "seedPhrases" | "secretKeys">;

export type BackupLoginAccount =
  | { type: "mnemonic"; seedFingerPrint: string }
  | { type: "secret_key"; address: { pkh: string } }
  | { type: "social"; idp: IDP; address: { pkh: string } }
  | { type: "ledger" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const invalidBackup = () => new CustomError("Invalid backup file.");

const throwRestoreError = () => {
  throw invalidBackup();
};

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
  const accounts = value["persist:accounts"];
  const root = value["persist:root"] ?? null;
  const nonce = value["user_requirements_nonce"] ?? null;
  if (
    typeof accounts !== "string" ||
    (root !== null && (typeof root !== "string" || !isRecord(parseBackupJson(root)))) ||
    (nonce !== null && typeof nonce !== "string")
  ) {
    throw invalidBackup();
  }
  const parsedAccounts = parseBackupJson(accounts);
  if (!isRecord(parsedAccounts)) {
    throw invalidBackup();
  }
  const backup: Backup = {
    "persist:accounts": accounts,
    "persist:root": root,
    user_requirements_nonce: nonce,
  };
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

// What this file needs from a persistor. The plain-storage persistor (desktop, mobile) and the
// redux-persist one that web still uses both provide it.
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
  const storage = createMemoryQueryStorage();
  await storage.setItem("persist:accounts", backup["persist:accounts"]);
  if (backup["persist:root"] !== null) {
    const root = parseBackupJson(backup["persist:root"]);
    if (!isRecord(root)) {
      throw invalidBackup();
    }
    if (Object.keys(root).length > 0) {
      await storage.setItem("persist:root", backup["persist:root"]);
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
    const webStore = makeStore(recordRestoreError);
    return {
      store: webStore,
      ...initializePersistence(webStore, nonce, storage, throwRestoreError),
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
    const stagedAccounts = await storage.getItem("persist:accounts");
    if (stagedAccounts === null) {
      throw invalidBackup();
    }
    return {
      "persist:accounts": stagedAccounts,
      "persist:root": await storage.getItem("persist:root"),
      user_requirements_nonce: backup.user_requirements_nonce,
    };
  } finally {
    persistor.pause();
  }
};

export const prepareDesktopBackup = async (text: string): Promise<Backup> =>
  stageBackup(parseBackup(parseBackupJson(text)).backup);

export const prepareWebBackup = async (backup: Backup, key: string) => {
  const encryptedNonce = backup.user_requirements_nonce;
  const nonce = encryptedNonce === null ? null : decryptBackupNonce(encryptedNonce, key);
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
  const entries = [
    ["persist:accounts", backup["persist:accounts"]],
    ["persist:root", backup["persist:root"]],
    ["user_requirements_nonce", backup.user_requirements_nonce],
  ] as const;
  const previous = entries.map(([key]) => [key, localStorage.getItem(key)] as const);
  const writtenKeys = new Set<string>();

  try {
    for (const entry of entries) {
      writeBackupEntry(entry);
      writtenKeys.add(entry[0]);
    }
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

export const useDownloadBackupFile = () => () => {
  const storage = {
    "persist:accounts": localStorage.getItem("persist:accounts"),
    "persist:root": localStorage.getItem("persist:root"),
    user_requirements_nonce: localStorage.getItem("user_requirements_nonce"),
  };

  const rawBackup = JSON.stringify(storage);

  const link = document.createElement("a");

  const currentDate = new Date().toISOString().slice(0, 10);
  link.href = `data:text/json;charset=utf-8,${encodeURIComponent(rawBackup)}`;
  link.download = `MaroniBackup_${currentDate}.json`;

  link.click();
};
