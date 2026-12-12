import { CustomError } from "@maroni/utils";

/**
 * The fewest key derivation iterations that encrypted data naming its own count may ask for:
 * the lowest count any such data was ever written with. It must never be raised, or data saved
 * with it, such as backup files, could no longer be read. New data is encrypted with the current
 * count, PASSWORD_KEY_DERIVATION.iterations, which may grow past it.
 */
export const MIN_KEY_DERIVATION_ITERATIONS = 600_000;

/**
 * The most key derivation iterations that encrypted data may ask for. It leaves room to raise
 * the count later, and keeps a file from making the app derive a key for minutes.
 */
export const MAX_KEY_DERIVATION_ITERATIONS = 10_000_000;

/**
 * Encrypted data in a form this code does not read: a field that is not hex or has the wrong
 * size, or a key derivation outside the bounds. Its password was not tried, so it is never a
 * wrong password.
 */
export class UnreadableEncryptedDataError extends CustomError {
  constructor(reason: string) {
    super(`Unreadable encrypted data: ${reason}.`);
    this.name = "UnreadableEncryptedDataError";
  }
}

/**
 * The iterations encrypted data names, when they are a whole number from
 * MIN_KEY_DERIVATION_ITERATIONS up to MAX_KEY_DERIVATION_ITERATIONS.
 */
export const checkKeyDerivationIterations = (iterations: unknown): number => {
  if (
    typeof iterations !== "number" ||
    !Number.isSafeInteger(iterations) ||
    iterations < MIN_KEY_DERIVATION_ITERATIONS ||
    iterations > MAX_KEY_DERIVATION_ITERATIONS
  ) {
    throw new UnreadableEncryptedDataError("key derivation iterations out of bounds");
  }
  return iterations;
};

const HEX = /^(?:[0-9a-f]{2})+$/i;

const hexBytes = (value: unknown, field: string): Uint8Array<ArrayBuffer> => {
  if (typeof value !== "string" || !HEX.test(value)) {
    throw new UnreadableEncryptedDataError(`${field} is not hex`);
  }
  return new Uint8Array(Buffer.from(value, "hex"));
};

/**
 * The bytes of the salt, the IV and the ciphertext with its tag, when each is hex of the size
 * the cipher uses.
 */
export const readEncryptedData = (
  data: { readonly iv: unknown; readonly salt: unknown; readonly data: unknown },
  sizes: { readonly iv: number; readonly salt: number; readonly tag: number }
) => {
  const iv = hexBytes(data.iv, "iv");
  const salt = hexBytes(data.salt, "salt");
  const ciphertext = hexBytes(data.data, "data");
  if (iv.length !== sizes.iv || salt.length !== sizes.salt || ciphertext.length < sizes.tag) {
    throw new UnreadableEncryptedDataError("a field has the wrong size");
  }
  return { iv, salt, ciphertext };
};
