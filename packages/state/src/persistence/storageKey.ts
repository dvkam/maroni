import {
  type IteratedEncryptedData,
  MAX_KEY_DERIVATION_ITERATIONS,
  MIN_KEY_DERIVATION_ITERATIONS,
  decryptWithAssociatedData,
  encryptWithAssociatedData,
} from "@maroni/crypto";

/**
 * The desktop app's storage key: a random key its stored wallet is encrypted with (see
 * ./desktopLayout.ts), kept in storage only wrapped with the wallet's password.
 *
 * The wrap is AES-256-GCM with a key derived from the password by PBKDF2-SHA256 in
 * `PASSWORD_KEY_DERIVATION.iterations` iterations, as the seed phrases and secret keys are, with
 * `STORAGE_KEY_ASSOCIATED_DATA` bound to it: the wrap does not open as any other data encrypted
 * with the password, and no such data opens as a wrap.
 */
export type WrappedStorageKey = IteratedEncryptedData;

export const STORAGE_KEY_ASSOCIATED_DATA = "maroni-storage-key/1";

/** 32 random bytes as hex, the form the web client's key ("nonce") has too. */
export const createStorageKey = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

/**
 * Wraps `key` with the password. It resolves only once the wrap has been opened again with the
 * same password and gave back the same key, so a wrap that is stored always opens.
 */
export const wrapStorageKey = async (key: string, password: string): Promise<WrappedStorageKey> => {
  const wrapped = await encryptWithAssociatedData(key, password, STORAGE_KEY_ASSOCIATED_DATA);
  if ((await decryptWithAssociatedData(wrapped, password, STORAGE_KEY_ASSOCIATED_DATA)) !== key) {
    throw new Error("The wrapped storage key does not unwrap to the storage key.");
  }
  return wrapped;
};

/**
 * The storage key inside a wrap. A wrong password ends in `DECRYPTION_ERROR`, as `decrypt` does;
 * it counts no attempt, so a caller that takes the password from the user runs it in
 * `withPasswordAttempt`.
 */
export const unwrapStorageKey = async (
  wrapped: WrappedStorageKey,
  password: string
): Promise<string> => decryptWithAssociatedData(wrapped, password, STORAGE_KEY_ASSOCIATED_DATA);

// The sizes `decryptWithAssociatedData` requires (packages/crypto/src/aesParameters.ts, which the
// package does not export), in bytes.
const SALT_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

// Hex of exactly `bytes` bytes, or of more than `bytes` when `atLeast` is set.
const isHexOf = (value: unknown, bytes: number, atLeast = false): value is string =>
  typeof value === "string" &&
  /^(?:[0-9a-f]{2})+$/i.test(value) &&
  (atLeast ? value.length > bytes * 2 : value.length === bytes * 2);

/**
 * Whether a value has the form of a wrap that `unwrapStorageKey` would try to open: iterations
 * within the bounds it accepts, and a salt, an IV and a ciphertext of the sizes it requires.
 * Whether it opens is known only with the password. It never throws.
 */
export const isWrappedStorageKey = (value: unknown): value is WrappedStorageKey =>
  typeof value === "object" &&
  value !== null &&
  "iterations" in value &&
  typeof value.iterations === "number" &&
  Number.isSafeInteger(value.iterations) &&
  value.iterations >= MIN_KEY_DERIVATION_ITERATIONS &&
  value.iterations <= MAX_KEY_DERIVATION_ITERATIONS &&
  "iv" in value &&
  isHexOf(value.iv, IV_BYTES) &&
  "salt" in value &&
  isHexOf(value.salt, SALT_BYTES) &&
  "data" in value &&
  isHexOf(value.data, TAG_BYTES, true);
