import crypto from "react-native-quick-crypto";
import { type CryptoKey } from "react-native-quick-crypto/lib/typescript/src/keys";
import { type RandomTypedArrays } from "react-native-quick-crypto/lib/typescript/src/random";

import { AES_MODE } from "../AES_MODE";
import { checkKeyDerivationIterations } from "../encryptedDataChecks";

// Use the full output of the hash to maximize the derived key's strength (sha256)
const KEY_SIZE = 32;

const NUM_ITERATIONS_V2 = 600000; // https://en.wikipedia.org/wiki/PBKDF2
const NUM_ITERATIONS_V1 = 10000; // https://github.com/trilitech/umami-v1/blob/main/src/utils/SecureStorage.res#L168

/** The same derivation as the web entry point's, described alike (see ../KDF.ts). */
export const PASSWORD_KEY_DERIVATION = {
  algorithm: "PBKDF2",
  hash: "SHA-256",
  iterations: NUM_ITERATIONS_V2,
  keyBits: KEY_SIZE * 8,
} as const;

export const derivePasswordBasedKeyV1 = async (
  password: string,
  salt: RandomTypedArrays
): Promise<CryptoKey> =>
  derivePasswordBasedKey(Buffer.alloc(32, password, "utf-8"), salt, NUM_ITERATIONS_V1);

/** As in ../KDF.ts: data that names its own iteration count passes it, within the same bounds. */
export const derivePasswordBasedKeyV2 = async (
  password: string,
  salt: RandomTypedArrays,
  iterations?: number
): Promise<CryptoKey> =>
  derivePasswordBasedKey(
    Buffer.from(password, "utf-8"),
    salt,
    iterations === undefined ? NUM_ITERATIONS_V2 : checkKeyDerivationIterations(iterations)
  );

const derivePasswordBasedKey = async (
  password: Buffer,
  salt: RandomTypedArrays,
  iterations: number
): Promise<CryptoKey> => {
  // PBKDF2 (Password Based Key Derivation Function 2) is typically used for deriving a cryptographic key from a password
  const derivedKey = crypto.pbkdf2Sync(
    password,
    Buffer.from(salt.buffer, salt.byteOffset, salt.byteLength),
    iterations,
    KEY_SIZE,
    "sha256"
  );

  return crypto.subtle.importKey("raw", derivedKey, AES_MODE, false, ["encrypt", "decrypt"]);
};
