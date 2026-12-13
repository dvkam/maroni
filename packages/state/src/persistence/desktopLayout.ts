import { type EncryptedData } from "@maroni/crypto";

import { decryptSlice, encryptSlice } from "./cryptoEnvelope";
import { type KeyValueStorage, METADATA_FIELD, type RecordLayout, plainLayout } from "./persistor";
import { type WrappedStorageKey, isWrappedStorageKey } from "./storageKey";

/**
 * How the desktop app stores its wallet once it is encrypted: every field sealed with the
 * storage key (./storageKey.ts) in the envelope the web client uses (./cryptoEnvelope.ts), under
 * keys of its own, so that no reader of the web's records or of the plain `persist:*` records
 * takes them for its own.
 *
 * Three fields of the accounts record stay plain JSON: `storageKey`, the storage key wrapped with
 * the password, which the lock screen opens; and `seedPhrases` and `secretKeys`, which are
 * encrypted with the password already, so that a damaged or lost wrap never takes them along. So
 * do the record's version marker (`_persist`) and nothing else.
 *
 * There is no older layout here: the plain `persist:*` records are read and removed only by the
 * explicit conversion in ./desktopConversion.ts, never when the wallet is opened.
 */

export const DESKTOP_ROOT_KEY = "maroni:desktop:v1:root";
export const DESKTOP_ACCOUNTS_KEY = "maroni:desktop:v1:accounts";

/** The field of the accounts record, and of the accounts slice, that holds the wrapped key. */
export const STORAGE_KEY_FIELD = "storageKey";

/**
 * A field of the accounts record that only the conversion writes: which plain accounts record it
 * was converted from (./desktopConversion.ts). It is sealed like any other field, never goes into
 * the store, and so is gone after the first write of the opened wallet.
 */
export const CONVERSION_MARKER_FIELD = "convertedFrom";

export const PLAIN_DESKTOP_ACCOUNTS_FIELDS: ReadonlySet<string> = new Set([
  STORAGE_KEY_FIELD,
  "seedPhrases",
  "secretKeys",
]);

const parse = (text: string): unknown => JSON.parse(text);

export const desktopLayout = (key: string): { root: RecordLayout; accounts: RecordLayout } => ({
  root: {
    key: DESKTOP_ROOT_KEY,
    encodeField: async (field, value) => encryptSlice(`root.${field}`, JSON.stringify(value), key),
    decodeField: async (field, stored) =>
      field === METADATA_FIELD
        ? parse(stored)
        : parse(await decryptSlice(`root.${field}`, stored, key)),
  },
  accounts: {
    key: DESKTOP_ACCOUNTS_KEY,
    encodeField: async (field, value) => {
      const text = JSON.stringify(value);
      if (PLAIN_DESKTOP_ACCOUNTS_FIELDS.has(field)) {
        return text;
      }
      const envelope = await encryptSlice(`accounts.${field}`, text, key);
      return envelope;
    },
    decodeField: async (field, stored) =>
      field === METADATA_FIELD || PLAIN_DESKTOP_ACCOUNTS_FIELDS.has(field)
        ? parse(stored)
        : parse(await decryptSlice(`accounts.${field}`, stored, key)),
  },
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStored = (text: string | null): text is string => typeof text === "string" && text !== "";

const parseOrUndefined = (text: string): unknown => {
  try {
    return parse(text);
  } catch {
    return undefined;
  }
};

// A stored record: an object of fields, each stored as a string. Undefined when it is not one.
const storedFields = (text: string | null): Record<string, unknown> | undefined => {
  if (!isStored(text)) {
    return undefined;
  }
  const fields = parseOrUndefined(text);
  return isRecord(fields) ? fields : undefined;
};

/** The wrapped key in the text of a desktop accounts record, or null when it has none. */
export const wrappedKeyIn = (accountsRecord: string | null): WrappedStorageKey | null => {
  const field = storedFields(accountsRecord)?.[STORAGE_KEY_FIELD];
  const wrapped = typeof field === "string" ? parseOrUndefined(field) : undefined;
  return isWrappedStorageKey(wrapped) ? wrapped : null;
};

/**
 * Whether the text of a plain `persist:accounts` record holds at least one account: a wallet
 * of an earlier version that the conversion takes over.
 */
export const holdsPlainWallet = (plainAccountsRecord: string | null): boolean => {
  const items = storedFields(plainAccountsRecord)?.["items"];
  const accounts = typeof items === "string" ? parseOrUndefined(items) : undefined;
  return Array.isArray(accounts) && accounts.length > 0;
};

const isHex = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[0-9a-f]{2})+$/i.test(value);

// A secret in the form `decrypt` reads: its three fields as hex.
const isWellFormedSecret = (value: unknown): value is EncryptedData =>
  isRecord(value) && isHex(value["iv"]) && isHex(value["salt"]) && isHex(value["data"]);

/**
 * A secret of a plain accounts record to check a password against: the first well-formed one,
 * in the order `useValidateMasterPassword` looks at them (secret keys, then seed phrases). Null
 * only when the record has none in a form that can be checked, which for a record that can be
 * read means a wallet of Ledger and social accounts only.
 */
export const passwordCheckIn = (plainAccountsRecord: string | null): EncryptedData | null => {
  const fields = storedFields(plainAccountsRecord);
  const secrets = (field: string): Record<string, unknown> => {
    const stored = fields?.[field];
    const value = typeof stored === "string" ? parseOrUndefined(stored) : undefined;
    return isRecord(value) ? value : {};
  };
  const candidates = Object.values({ ...secrets("secretKeys"), ...secrets("seedPhrases") });
  return candidates.find(isWellFormedSecret) ?? null;
};

/** What the desktop app finds in storage when it starts, before any password is entered. */
export type StoredDesktopWallet =
  /** No wallet: nothing is stored, or only `persist:*` records without accounts. */
  | { readonly kind: "none" }
  /** An encrypted wallet, opened with the password that opens `wrappedKey`. */
  | { readonly kind: "locked"; readonly wrappedKey: WrappedStorageKey }
  /**
   * An encrypted wallet, and next to it a plain `persist:*` wallet with accounts. Either a
   * conversion stopped before it removed the plain copy, or an earlier version wrote a wallet of
   * its own there later. After unlocking, `convertEarlierWallet` tells the two apart; nothing
   * else may remove the plain records.
   */
  | { readonly kind: "unfinished"; readonly wrappedKey: WrappedStorageKey }
  /**
   * A plain `persist:*` wallet with accounts, as an earlier version stored it, and no desktop
   * wallet that can be opened: none at all, or a desktop accounts record without a usable
   * wrapped key, which the conversion sets aside. The password is checked against
   * `passwordCheck`; null when the wallet has no seed phrase or secret key, and so no password
   * yet.
   */
  | { readonly kind: "earlier"; readonly passwordCheck: EncryptedData | null }
  /**
   * A desktop accounts record without a usable wrapped key, and no plain wallet beside it:
   * nothing opens it.
   */
  | { readonly kind: "unreadable" };

/**
 * Tells what is stored, from the plain parts of the records alone. It is synchronous, writes
 * nothing, and throws only when the storage itself does.
 */
export const readStoredDesktopWallet = (storage: {
  getItem: (key: string) => string | null;
}): StoredDesktopWallet => {
  const desktopAccounts = storage.getItem(DESKTOP_ACCOUNTS_KEY);
  const plainAccounts = storage.getItem(plainLayout.accounts.key);
  const plainWallet = holdsPlainWallet(plainAccounts);
  const wrappedKey = isStored(desktopAccounts) ? wrappedKeyIn(desktopAccounts) : null;
  if (wrappedKey !== null) {
    return plainWallet ? { kind: "unfinished", wrappedKey } : { kind: "locked", wrappedKey };
  }
  if (plainWallet) {
    return { kind: "earlier", passwordCheck: passwordCheckIn(plainAccounts) };
  }
  return isStored(desktopAccounts) ? { kind: "unreadable" } : { kind: "none" };
};

const MISSING_WRAP =
  "Refused to store the desktop accounts record without its wrapped storage key: nothing could open the wallet again.";

/**
 * The storage the desktop persistence writes through: it refuses, by throwing, any write of the
 * accounts record that carries no wrapped key, so that a store that lost its `storageKey` can
 * never replace the one record that opens the wallet. Everything else passes unchanged.
 */
export const guardDesktopAccountsWrites = (storage: KeyValueStorage): KeyValueStorage => ({
  getItem: (key): string | null | Promise<string | null> => storage.getItem(key),
  setItem: (key, value) => {
    if (key === DESKTOP_ACCOUNTS_KEY && wrappedKeyIn(value) === null) {
      throw new Error(MISSING_WRAP);
    }
    return storage.setItem(key, value);
  },
  removeItem: key => storage.removeItem(key),
  ...(storage.synchronous === undefined ? {} : { synchronous: storage.synchronous }),
});
