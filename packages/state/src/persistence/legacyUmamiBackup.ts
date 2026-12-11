/**
 * Legacy Umami backup compatibility adapter.
 * Exists solely to import legacy UmamiBackup_*.json files
 * (persist:accounts, persist:root, user_requirements_nonce) and to read
 * legacy crypto-js OpenSSL "Salted__" AES strings during one-time upgrade.
 * Do not use for new Maroni state or new encryption.
 */

const SALT_HEADER = "Salted__";
const SALT_SIZE = 8;
const KEY_SIZE = 32;
const IV_SIZE = 16;
const MD5_SIZE = 16;

const MD5_SHIFTS: readonly (readonly [number, number, number, number])[] = [
  [7, 12, 17, 22],
  [5, 9, 14, 20],
  [4, 11, 16, 23],
  [6, 10, 15, 21],
];

const md5Shift = (step: number): number => MD5_SHIFTS[step >>> 4]?.[step & 3] ?? 0;

const rotateLeft = (value: number, bits: number): number =>
  (value << bits) | (value >>> (32 - bits));

/**
 * MD5 as specified in RFC 1321. It is broken as a hash and is here only because the
 * crypto-js format derives its AES key with it; nothing new may depend on it.
 */
export const md5 = (input: Uint8Array): Uint8Array<ArrayBuffer> => {
  const paddedLength = (((input.length + 8) >>> 6) << 6) + 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, (input.length << 3) >>> 0, true);
  view.setUint32(paddedLength - 4, input.length >>> 29, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let step = 0; step < 64; step++) {
      let mixed: number;
      let wordIndex: number;
      if (step < 16) {
        mixed = (b & c) | (~b & d);
        wordIndex = step;
      } else if (step < 32) {
        mixed = (d & b) | (~d & c);
        wordIndex = (5 * step + 1) & 15;
      } else if (step < 48) {
        mixed = b ^ c ^ d;
        wordIndex = (3 * step + 5) & 15;
      } else {
        mixed = c ^ (b | ~d);
        wordIndex = (7 * step) & 15;
      }
      const constant = Math.floor(Math.abs(Math.sin(step + 1)) * 0x100000000);
      const sum = (a + mixed + constant + view.getUint32(offset + wordIndex * 4, true)) | 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotateLeft(sum, md5Shift(step))) | 0;
    }

    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  const digest = new Uint8Array(MD5_SIZE);
  const digestView = new DataView(digest.buffer);
  [a0, b0, c0, d0].forEach((word, index) => digestView.setUint32(index * 4, word >>> 0, true));
  return digest;
};

const concatBytes = (...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
};

// OpenSSL EVP_BytesToKey with MD5 and one iteration, as crypto-js uses for passphrases.
const deriveKeyAndIv = (passphrase: Uint8Array, salt: Uint8Array) => {
  const derived = new Uint8Array(KEY_SIZE + IV_SIZE);
  let block: Uint8Array = new Uint8Array(0);
  for (let offset = 0; offset < derived.length; offset += MD5_SIZE) {
    block = md5(concatBytes(block, passphrase, salt));
    derived.set(block, offset);
  }
  return { key: derived.slice(0, KEY_SIZE), iv: derived.slice(KEY_SIZE) };
};

const decodeBase64 = (text: string): Uint8Array<ArrayBuffer> | null => {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
};

/**
 * Decrypts a string produced by crypto-js `AES.encrypt(text, passphrase).toString()`.
 * Returns null when the input is not in that format, the passphrase is wrong, or the
 * result is empty, which is how the old code treated all three.
 */
export const decryptLegacyAes = async (
  ciphertext: string,
  passphrase: string
): Promise<string | null> => {
  const bytes = decodeBase64(ciphertext);
  const headerSize = SALT_HEADER.length + SALT_SIZE;
  if (
    bytes === null ||
    bytes.length <= headerSize ||
    (bytes.length - headerSize) % IV_SIZE !== 0 ||
    String.fromCharCode(...bytes.subarray(0, SALT_HEADER.length)) !== SALT_HEADER
  ) {
    return null;
  }

  const salt = bytes.subarray(SALT_HEADER.length, headerSize);
  const { key, iv } = deriveKeyAndIv(new TextEncoder().encode(passphrase), salt);

  try {
    const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["decrypt"]);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv },
      cryptoKey,
      bytes.slice(headerSize)
    );
    const text = new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
    return text === "" ? null : text;
  } catch {
    return null;
  }
};
