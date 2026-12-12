import {
  MAX_KEY_DERIVATION_ITERATIONS,
  MIN_KEY_DERIVATION_ITERATIONS,
  UnreadableEncryptedDataError,
  WrongPasswordError,
  decryptWithAssociatedData,
  encryptWithAssociatedData,
} from "@maroni/crypto";

import { invalidBackupFile } from "./invalidBackupFile";
import { withBackupFilePassword } from "../utils/passwordAttempts";

/**
 * An encrypted backup file, as the desktop app saves it: the whole text of a plain backup file
 * (see `useDownloadBackupFile`), encrypted with a password. Only the envelope can be read without
 * it: that it is a Maroni backup, of which version, how its key is derived, and its size.
 *
 * `salt`, `iv` and `data` are hex, as in `EncryptedData`. The cipher is AES-256-GCM with a key
 * derived by PBKDF2-SHA256 in `kdf.iterations` iterations (packages/crypto, AES.ts and KDF.ts).
 * The format name and version are its additional authenticated data (`associatedData`), so the
 * ciphertext does not decrypt under another name or version.
 */
export type EncryptedBackupFile = {
  readonly format: typeof BACKUP_FILE_FORMAT;
  readonly version: typeof BACKUP_FILE_VERSION;
  readonly kdf: { readonly name: typeof BACKUP_FILE_KDF; readonly iterations: number };
  readonly salt: string;
  readonly iv: string;
  readonly data: string;
};

export const BACKUP_FILE_FORMAT = "maroni-backup";
export const BACKUP_FILE_VERSION = 1;
const BACKUP_FILE_KDF = "PBKDF2-SHA256";

const associatedData = (file: Pick<EncryptedBackupFile, "format" | "version">) =>
  `${file.format}/${file.version}`;

/** The text of an encrypted backup file holding `plainText`, encrypted with the password. */
export const encryptBackupFile = async (plainText: string, password: string): Promise<string> => {
  const envelope = { format: BACKUP_FILE_FORMAT, version: BACKUP_FILE_VERSION } as const;
  const { iterations, salt, iv, data } = await encryptWithAssociatedData(
    plainText,
    password,
    associatedData(envelope)
  );
  const file: EncryptedBackupFile = {
    ...envelope,
    kdf: { name: BACKUP_FILE_KDF, iterations },
    salt,
    iv,
    data,
  };
  return JSON.stringify(file);
};

/** What a backup file holds: the text of a plain one, or an encrypted one that needs its password. */
export type BackupFileContent =
  | { readonly encrypted: false; readonly text: string }
  | { readonly encrypted: true; readonly file: EncryptedBackupFile };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isHex = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[0-9a-f]{2})+$/i.test(value);

const parseJson = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
};

// The envelope of an encrypted backup file, when it is one of a version this code reads. The
// sizes of the salt, the IV and the data are checked where they are decrypted.
const readEnvelope = (value: Record<string, unknown>): EncryptedBackupFile => {
  const { format, version, kdf, salt, iv, data } = value;
  if (
    format !== BACKUP_FILE_FORMAT ||
    version !== BACKUP_FILE_VERSION ||
    !isRecord(kdf) ||
    kdf["name"] !== BACKUP_FILE_KDF ||
    typeof kdf["iterations"] !== "number" ||
    !Number.isSafeInteger(kdf["iterations"]) ||
    // A fixed floor, not the current count: files saved before the count is raised stay readable.
    kdf["iterations"] < MIN_KEY_DERIVATION_ITERATIONS ||
    kdf["iterations"] > MAX_KEY_DERIVATION_ITERATIONS ||
    !isHex(salt) ||
    !isHex(iv) ||
    !isHex(data)
  ) {
    throw invalidBackupFile();
  }
  return {
    format,
    version,
    kdf: { name: BACKUP_FILE_KDF, iterations: kdf["iterations"] },
    salt,
    iv,
    data,
  };
};

/**
 * Tells an encrypted backup file from a plain one. A JSON object with a "format" key is an
 * encrypted file, and one of an unknown format or version, or a malformed one, is an invalid
 * file. No plain backup file has that key: its keys are the storage keys it copies. Anything else
 * is passed on as a plain file, to be read as before.
 */
export const readBackupFile = (text: string): BackupFileContent => {
  const parsed = parseJson(text);
  if (isRecord(parsed) && "format" in parsed) {
    return { encrypted: true, file: readEnvelope(parsed) };
  }
  return { encrypted: false, text };
};

/**
 * A password the file did not decrypt with. AES-GCM fails alike for a wrong password and for a
 * file whose bytes were changed or cut short, so the message says both. It is a
 * `WrongPasswordError`, which the password field shows as it shows any wrong password.
 */
class WrongBackupFilePasswordError extends WrongPasswordError {
  constructor(cause: unknown) {
    super(null, Date.now(), cause);
    this.name = "WrongBackupFilePasswordError";
    this.message = "Wrong password, or the file is damaged.";
  }
}

/**
 * The text of the plain backup file inside an encrypted one. A wrong password, or a damaged file,
 * ends in a `WrongPasswordError` that says both; like the web app's backup import, it is not
 * counted towards the waits of the wallet stored here (see `withBackupFilePassword`). A file this
 * code cannot decrypt for any other reason is an invalid backup file. Nothing is stored.
 */
export const decryptBackupFile = async (
  file: EncryptedBackupFile,
  password: string
): Promise<string> => {
  try {
    return await withBackupFilePassword(async () =>
      decryptWithAssociatedData(
        { iterations: file.kdf.iterations, salt: file.salt, iv: file.iv, data: file.data },
        password,
        associatedData(file)
      )
    );
  } catch (error) {
    if (error instanceof UnreadableEncryptedDataError) {
      throw invalidBackupFile();
    }
    if (error instanceof WrongPasswordError) {
      throw new WrongBackupFilePasswordError(error.cause);
    }
    throw error;
  }
};
