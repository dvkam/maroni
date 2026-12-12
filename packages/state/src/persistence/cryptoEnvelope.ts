/**
 * The one place that encrypts persisted web state and the key ("nonce") it is encrypted with.
 *
 * - State slices are encrypted with a key derived from the random 256-bit nonce.
 * - The nonce itself is stored encrypted under the decrypted seed phrase or secret key of the
 *   wallet's default account, which the login flow obtains by decrypting it with the password.
 *
 * Both derive their key with HKDF-SHA256, which is fast and therefore only fit for inputs that
 * cannot be guessed. Neither of the two is a password; the password is only ever used, with
 * PBKDF2, on the seed phrases and secret keys themselves.
 *
 * Both use AES-256-GCM. The associated data names what is being decrypted and is computed by
 * the reader from what it asked for; it is never read from the stored envelope. A slice
 * stored under another slice's name, or a slice offered as the nonce, fails to decrypt.
 */

// Version of this encryption format. It is not the state schema version used by migrations:
// a schema bump must not make existing ciphertext unreadable.
const FORMAT = "enc1";

const SALT_SIZE = 16;
const IV_SIZE = 12;

const SLICE_ALG = "hkdf-aes-gcm";

type Algorithm = typeof SLICE_ALG;

type Envelope = {
  v: 1;
  alg: Algorithm;
  salt: string;
  iv: string;
  ct: string;
};

const UNREADABLE = "Stored data could not be decrypted.";

const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

const sliceContext = (sliceName: string) => utf8(`maroni-slice:${sliceName}:${FORMAT}`);
const nonceContext = () => utf8(`maroni-nonce:${FORMAT}`);

// Bytes turned into characters per call: well below the number of arguments engines accept.
export const BASE64_CHUNK = 0x2000;

/**
 * The same text as `btoa` of one character per byte, built a chunk at a time: adding the
 * characters one by one, or spreading the bytes, took a large part of a second for a cache of a
 * few megabytes. Exported for tests only.
 */
export const toBase64 = (bytes: Uint8Array): string => {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK) {
    const characters: unknown = Reflect.apply(
      String.fromCharCode,
      null,
      bytes.subarray(start, start + BASE64_CHUNK)
    );
    if (typeof characters !== "string") {
      throw new TypeError("String.fromCharCode returned no string.");
    }
    parts.push(characters);
  }
  return btoa(parts.join(""));
};

const fromBase64 = (text: string, expectedLength?: number): Uint8Array<ArrayBuffer> => {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    throw new Error(UNREADABLE);
  }
  if (binary.length === 0 || (expectedLength !== undefined && binary.length !== expectedLength)) {
    throw new Error(UNREADABLE);
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseEnvelope = (serialized: string, alg: Algorithm) => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error(UNREADABLE);
  }
  if (!isRecord(parsed) || parsed["v"] !== 1 || parsed["alg"] !== alg) {
    throw new Error(UNREADABLE);
  }
  const { salt, iv, ct } = parsed;
  if (typeof salt !== "string" || typeof iv !== "string" || typeof ct !== "string") {
    throw new Error(UNREADABLE);
  }
  return {
    salt: fromBase64(salt, SALT_SIZE),
    iv: fromBase64(iv, IV_SIZE),
    ciphertext: fromBase64(ct),
  };
};

const deriveSliceKey = async (
  nonce: string,
  salt: Uint8Array<ArrayBuffer>,
  context: Uint8Array<ArrayBuffer>,
  usage: "encrypt" | "decrypt"
): Promise<CryptoKey> => {
  const material = await crypto.subtle.importKey("raw", utf8(nonce), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: context },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );
};

const seal = async (
  alg: Algorithm,
  plaintext: string,
  context: Uint8Array<ArrayBuffer>,
  deriveKey: (salt: Uint8Array<ArrayBuffer>) => Promise<CryptoKey>
): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context },
    await deriveKey(salt),
    utf8(plaintext)
  );
  const envelope: Envelope = {
    v: 1,
    alg,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ciphertext)),
  };
  return JSON.stringify(envelope);
};

const open = async (
  alg: Algorithm,
  serialized: string,
  context: Uint8Array<ArrayBuffer>,
  deriveKey: (salt: Uint8Array<ArrayBuffer>) => Promise<CryptoKey>
): Promise<string> => {
  const { salt, iv, ciphertext } = parseEnvelope(serialized, alg);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: context },
      await deriveKey(salt),
      ciphertext
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
  } catch {
    throw new Error(UNREADABLE);
  }
};

/** Whether a stored string is one of our envelopes, as opposed to legacy or plain data. */
export const isEnvelope = (serialized: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(serialized);
    return isRecord(parsed) && parsed["v"] === 1 && typeof parsed["ct"] === "string";
  } catch {
    return false;
  }
};

export const encryptSlice = async (
  sliceName: string,
  plaintext: string,
  nonce: string
): Promise<string> => {
  const context = sliceContext(sliceName);
  return seal(SLICE_ALG, plaintext, context, async salt =>
    deriveSliceKey(nonce, salt, context, "encrypt")
  );
};

/** Throws when the data was not encrypted for this slice with this nonce. */
export const decryptSlice = async (
  sliceName: string,
  serialized: string,
  nonce: string
): Promise<string> => {
  const context = sliceContext(sliceName);
  return open(SLICE_ALG, serialized, context, async salt =>
    deriveSliceKey(nonce, salt, context, "decrypt")
  );
};

/**
 * `secret` is the decrypted seed phrase or secret key of the wallet's default account, never a
 * password: the key derivation used here is fast and only safe for a secret that cannot be
 * guessed.
 */
export const wrapNonce = async (nonce: string, secret: string): Promise<string> => {
  const context = nonceContext();
  return seal(SLICE_ALG, nonce, context, async salt =>
    deriveSliceKey(secret, salt, context, "encrypt")
  );
};

/** Throws when the secret is wrong or the stored value is not a wrapped nonce. */
export const unwrapNonce = async (serialized: string, secret: string): Promise<string> => {
  const context = nonceContext();
  return open(SLICE_ALG, serialized, context, async salt =>
    deriveSliceKey(secret, salt, context, "decrypt")
  );
};
