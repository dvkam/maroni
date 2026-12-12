import { AES_MODE } from "./AES_MODE";
import { checkKeyDerivationIterations } from "./encryptedDataChecks";

const BYTE_TO_BIT = 8;
// Use the full output of the hash to maximize the derived key's strength (sha256)
const KEY_SIZE = 32;

const NUM_ITERATIONS_V2 = 600000; // https://en.wikipedia.org/wiki/PBKDF2
const NUM_ITERATIONS_V1 = 10000; // https://github.com/trilitech/umami-v1/blob/main/src/utils/SecureStorage.res#L168

/**
 * How the key that encrypts the seed phrases and secret keys is made from the password. The apps'
 * Security panels show these values, so they change with the derivation itself.
 */
export const PASSWORD_KEY_DERIVATION = {
  algorithm: "PBKDF2",
  hash: "SHA-256",
  iterations: NUM_ITERATIONS_V2,
  keyBits: KEY_SIZE * BYTE_TO_BIT,
} as const;

export const derivePasswordBasedKeyV1 = async (
  password: string,
  salt: Uint8Array
): Promise<CryptoKey> =>
  derivePasswordBasedKey(Buffer.alloc(32, password, "utf-8"), salt, NUM_ITERATIONS_V1);

/**
 * The key of the current derivation, in PASSWORD_KEY_DERIVATION.iterations iterations. Data that
 * names its own iteration count passes it here; a count outside MIN_KEY_DERIVATION_ITERATIONS to
 * MAX_KEY_DERIVATION_ITERATIONS is refused with an UnreadableEncryptedDataError.
 */
export const derivePasswordBasedKeyV2 = async (
  password: string,
  salt: Uint8Array,
  iterations?: number
): Promise<CryptoKey> =>
  derivePasswordBasedKey(
    Buffer.from(password, "utf-8"),
    salt,
    iterations === undefined
      ? PASSWORD_KEY_DERIVATION.iterations
      : checkKeyDerivationIterations(iterations)
  );

const derivePasswordBasedKey = async (
  password: Buffer<ArrayBuffer>,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> => {
  // PBKDF2 (Password Based Key Derivation Function 2) is typically used for deriving a cryptographic key from a password
  const algorithm = {
    name: PASSWORD_KEY_DERIVATION.algorithm,
    salt: new Uint8Array(salt),
    iterations,
    hash: PASSWORD_KEY_DERIVATION.hash,
  };

  // brings raw password into the Web Cryptography API environment.
  const baseKey = await crypto.subtle.importKey("raw", password, algorithm.name, false, [
    "deriveKey",
  ]);

  return crypto.subtle.deriveKey(
    algorithm,
    baseKey,
    { name: AES_MODE, length: PASSWORD_KEY_DERIVATION.keyBits },
    false,
    ["encrypt", "decrypt"]
  );
};
