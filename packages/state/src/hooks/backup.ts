import { type IDP } from "@maroni/social-auth";
import { CustomError } from "@maroni/utils";

import { type AccountsState } from "../slices";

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

export const useRestoreBackup = () => (value: unknown) => {
  const { backup, parsedAccounts } = parseBackup(
    typeof value === "string" ? parseBackupJson(value) : value
  );
  const { defaultAccount, items } = parsedAccounts;
  if (
    !(typeof defaultAccount === "string" && isRecord(parseBackupJson(defaultAccount))) &&
    !(typeof items === "string" && Array.isArray(parseBackupJson(items)))
  ) {
    throw invalidBackup();
  }
  restoreBackupFile(backup);
};

const writeBackupEntry = ([key, value]: readonly [string, string | null]) => {
  if (value === null) {
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, value);
  }
};

export const restoreBackupFile = (backup: Backup, afterRestore?: () => void) => {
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
    afterRestore?.();
  } catch (error) {
    // Free space before restoring the old values in case the new backup exceeded the quota.
    for (const key of writtenKeys) {
      localStorage.removeItem(key);
    }
    previous.filter(([key]) => writtenKeys.has(key)).forEach(writeBackupEntry);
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
  link.download = `UmamiBackup_${currentDate}.json`;

  link.click();
};
