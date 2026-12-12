import { decryptSlice, encryptSlice } from "./cryptoEnvelope";
import { decryptLegacyAes } from "./legacyUmamiBackup";
import { METADATA_FIELD, type RecordLayout } from "./persistor";

/**
 * How the web client stores its state: every field encrypted with the session nonce, under
 * keys of its own. The older layout (redux-persist with crypto-js, under `persist:*`) is still
 * read, once, so existing profiles and backup files open; it is never written.
 */

export const WEB_ROOT_KEY = "maroni:persist:v1:root";
export const WEB_ACCOUNTS_KEY = "maroni:persist:v1:accounts";
export const LEGACY_ROOT_KEY = "persist:root";
export const LEGACY_ACCOUNTS_KEY = "persist:accounts";

// The login screen needs these before the nonce is known: which account to log in with, and
// the secrets to check the password against. The secrets are encrypted with the password
// already; the default account is stored without its confidential fields. The web Security menu
// tells the user what stays readable (apps/web/src/utils/securityFacts.ts).
const PLAIN_ACCOUNTS_FIELDS = new Set(["defaultAccount", "seedPhrases", "secretKeys"]);

/** The fields of the accounts record that hold what the password encrypts. */
export const ACCOUNTS_SECRET_FIELDS = ["seedPhrases", "secretKeys"] as const;

// The root slices the older layout encrypted. It left the others as plain JSON.
const LEGACY_ENCRYPTED_ROOT_FIELDS = new Set(["contacts", "batches", "multisigs", "networks"]);

const NOT_ENCRYPTED = "Stored data is not encrypted.";

const parse = (text: string): unknown => JSON.parse(text);

const decryptLegacyField = async (stored: string, nonce: string): Promise<unknown> => {
  // redux-persist stringified the ciphertext like any other field value.
  const ciphertext = parse(stored);
  if (typeof ciphertext !== "string") {
    throw new Error(NOT_ENCRYPTED);
  }
  const text = await decryptLegacyAes(ciphertext, nonce);
  if (text === null) {
    throw new Error("Stored data could not be decrypted.");
  }
  return parse(text);
};

export const webLayout = (nonce: string): { root: RecordLayout; accounts: RecordLayout } => ({
  root: {
    key: WEB_ROOT_KEY,
    encodeField: async (field, value) =>
      encryptSlice(`root.${field}`, JSON.stringify(value), nonce),
    decodeField: async (field, stored) =>
      field === METADATA_FIELD
        ? parse(stored)
        : parse(await decryptSlice(`root.${field}`, stored, nonce)),
    legacy: {
      key: LEGACY_ROOT_KEY,
      decodeField: async (field, stored) => {
        if (!LEGACY_ENCRYPTED_ROOT_FIELDS.has(field)) {
          return parse(stored);
        }
        const value = await decryptLegacyField(stored, nonce);
        return value;
      },
    },
  },
  accounts: {
    key: WEB_ACCOUNTS_KEY,
    encodeField: async (field, value) => {
      const text = JSON.stringify(value);
      if (PLAIN_ACCOUNTS_FIELDS.has(field)) {
        return text;
      }
      const envelope = await encryptSlice(`accounts.${field}`, text, nonce);
      return envelope;
    },
    decodeField: async (field, stored) =>
      field === METADATA_FIELD || PLAIN_ACCOUNTS_FIELDS.has(field)
        ? parse(stored)
        : parse(await decryptSlice(`accounts.${field}`, stored, nonce)),
    legacy: {
      key: LEGACY_ACCOUNTS_KEY,
      // The older layout encrypted everything else in this record, its version marker included.
      decodeField: async (field, stored) => {
        if (PLAIN_ACCOUNTS_FIELDS.has(field)) {
          return parse(stored);
        }
        const value = await decryptLegacyField(stored, nonce);
        return value;
      },
    },
  },
});
