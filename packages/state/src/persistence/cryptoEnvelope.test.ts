import {
  BASE64_CHUNK,
  decryptSlice,
  encryptSlice,
  isEnvelope,
  toBase64,
  unwrapNonce,
  wrapNonce,
} from "./cryptoEnvelope";

const NONCE = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const OTHER_NONCE = "60303ae22b998861bce3b28f33eec1be758a213c86c93c076dbe9f558c11c752";
const PASSWORD = "Password123!@#";
const CONTACTS = JSON.stringify({ tz1abc: { name: "Alice ✓", pkh: "tz1abc" } });

// Deriving a key from a password is slow on purpose.
const SLOW = 30000;

const parseRecord = (serialized: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(serialized);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object");
  }
  const record: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    record[key] = value;
  }
  return record;
};

const withField = (serialized: string, change: Record<string, unknown>) =>
  JSON.stringify({ ...parseRecord(serialized), ...change });

describe("slice encryption", () => {
  it("returns what was encrypted", async () => {
    const envelope = await encryptSlice("contacts", CONTACTS, NONCE);

    await expect(decryptSlice("contacts", envelope, NONCE)).resolves.toBe(CONTACTS);
  });

  it("handles an empty value", async () => {
    const envelope = await encryptSlice("batches", "", NONCE);

    await expect(decryptSlice("batches", envelope, NONCE)).resolves.toBe("");
  });

  it("stores only the version, algorithm, salt, iv and ciphertext", async () => {
    const envelope = await encryptSlice("contacts", CONTACTS, NONCE);

    expect(Object.keys(parseRecord(envelope)).toSorted()).toEqual(["alg", "ct", "iv", "salt", "v"]);
    expect(envelope).not.toContain("Alice");
    expect(envelope).not.toContain("contacts");
  });

  it("never produces the same output twice", async () => {
    const first = await encryptSlice("contacts", CONTACTS, NONCE);
    const second = await encryptSlice("contacts", CONTACTS, NONCE);

    expect(first).not.toBe(second);
  });

  it("refuses another nonce", async () => {
    const envelope = await encryptSlice("contacts", CONTACTS, NONCE);

    await expect(decryptSlice("contacts", envelope, OTHER_NONCE)).rejects.toThrow(
      "Stored data could not be decrypted."
    );
  });

  it("refuses data that was encrypted for another slice", async () => {
    const envelope = await encryptSlice("contacts", CONTACTS, NONCE);

    await expect(decryptSlice("networks", envelope, NONCE)).rejects.toThrow(
      "Stored data could not be decrypted."
    );
  });

  it("refuses data that was changed after encryption", async () => {
    const envelope = await encryptSlice("contacts", CONTACTS, NONCE);
    const other = await encryptSlice("contacts", "{}", NONCE);
    const otherParts = parseRecord(other);

    for (const change of [
      { ct: otherParts["ct"] },
      { iv: otherParts["iv"] },
      { salt: otherParts["salt"] },
      { v: 2 },
      { alg: "pbkdf2-aes-gcm" },
      { salt: "AAAA" },
      { iv: "not base64!" },
      { ct: "" },
    ]) {
      await expect(decryptSlice("contacts", withField(envelope, change), NONCE)).rejects.toThrow(
        "Stored data could not be decrypted."
      );
    }
  });

  it.each([
    ["plain JSON state", CONTACTS],
    ["text that is not JSON", "U2FsdGVkX1+2kVvTrwfgbrj91XpEgk6HoLUmVdacv8FAwgC5z4JHLeUiRZEuoTLz"],
    ["a JSON array", "[]"],
    ["an empty string", ""],
  ])("refuses %s", async (_name, stored) => {
    await expect(decryptSlice("contacts", stored, NONCE)).rejects.toThrow(
      "Stored data could not be decrypted."
    );
  });
});

describe("nonce wrapping", () => {
  it(
    "returns the nonce for the right password only",
    async () => {
      const wrapped = await wrapNonce(NONCE, PASSWORD);

      expect(wrapped).not.toContain(NONCE);
      await expect(unwrapNonce(wrapped, PASSWORD)).resolves.toBe(NONCE);
      await expect(unwrapNonce(wrapped, `${PASSWORD} `)).rejects.toThrow(
        "Stored data could not be decrypted."
      );
    },
    SLOW
  );

  it(
    "keeps slices and the nonce apart",
    async () => {
      const wrapped = await wrapNonce(NONCE, PASSWORD);
      const slice = await encryptSlice("nonce", NONCE, PASSWORD);

      await expect(decryptSlice("nonce", wrapped, PASSWORD)).rejects.toThrow(
        "Stored data could not be decrypted."
      );
      await expect(unwrapNonce(slice, PASSWORD)).rejects.toThrow(
        "Stored data could not be decrypted."
      );
      await expect(
        unwrapNonce(withField(slice, { alg: "pbkdf2-aes-gcm" }), PASSWORD)
      ).rejects.toThrow("Stored data could not be decrypted.");
    },
    SLOW
  );
});

// The envelope code as it was before base64 was built a chunk at a time: one character per byte.
// Envelopes it wrote are stored in browsers, and the new code must write the same text.
const utf8 = (text: string) => new TextEncoder().encode(text);

const toBase64Before = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
};

const fromBase64Before = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const sliceKeyBefore = async (
  sliceName: string,
  nonce: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: "encrypt" | "decrypt"
) =>
  crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: utf8(`maroni-slice:${sliceName}:enc1`) },
    await crypto.subtle.importKey("raw", utf8(nonce), "HKDF", false, ["deriveKey"]),
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );

const encryptSliceBefore = async (sliceName: string, plaintext: string, nonce: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8(`maroni-slice:${sliceName}:enc1`) },
    await sliceKeyBefore(sliceName, nonce, salt, "encrypt"),
    utf8(plaintext)
  );
  return JSON.stringify({
    v: 1,
    alg: "hkdf-aes-gcm",
    salt: toBase64Before(salt),
    iv: toBase64Before(iv),
    ct: toBase64Before(new Uint8Array(ct)),
  });
};

const decryptSliceBefore = async (sliceName: string, serialized: string, nonce: string) => {
  const envelope = parseRecord(serialized);
  const field = (name: string) => fromBase64Before(String(envelope[name]));
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: field("iv"), additionalData: utf8(`maroni-slice:${sliceName}:enc1`) },
    await sliceKeyBefore(sliceName, nonce, field("salt"), "decrypt"),
    field("ct")
  );
  return new TextDecoder().decode(plaintext);
};

// Lengths on both sides of every chunk boundary, and a few small ones.
const AROUND_CHUNKS = [0, 1, 2, 3, 16, 17].concat(
  [1, 2, 3].flatMap(chunks => [-2, -1, 0, 1, 2].map(offset => chunks * BASE64_CHUNK + offset))
);

const randomBytes = (length: number) => {
  const bytes = new Uint8Array(length);
  // getRandomValues fills at most 65536 bytes at a time
  for (let start = 0; start < length; start += 65536) {
    crypto.getRandomValues(bytes.subarray(start, start + 65536));
  }
  return bytes;
};

// Printable ASCII, so that each character is one byte and the ciphertext is the length plus the
// 16-byte tag.
const randomText = (length: number) =>
  Array.from(randomBytes(length), byte => String.fromCharCode(32 + (byte % 95))).join("");

describe("base64 of envelopes", () => {
  it.each(AROUND_CHUNKS)("is the same text as before for %i random bytes", length => {
    const bytes = randomBytes(length);

    expect(toBase64(bytes)).toBe(toBase64Before(bytes));
  });

  it("is the same text as before for every byte value", () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);

    expect(toBase64(bytes)).toBe(toBase64Before(bytes));
  });

  // The ciphertext is the plaintext and a 16-byte tag, so these put it around the boundaries.
  const PLAINTEXT_LENGTHS = AROUND_CHUNKS.filter(length => length >= 16).map(length => length - 16);

  it.each(PLAINTEXT_LENGTHS)(
    "opens envelopes written before, and before opens new ones, for %i characters",
    async length => {
      const text = randomText(length);

      const written = await encryptSliceBefore("queryCache", text, NONCE);
      await expect(decryptSlice("queryCache", written, NONCE)).resolves.toBe(text);

      const writtenNow = await encryptSlice("queryCache", text, NONCE);
      await expect(decryptSliceBefore("queryCache", writtenNow, NONCE)).resolves.toBe(text);
    }
  );
});

describe("isEnvelope", () => {
  it("recognises envelopes and nothing else", async () => {
    expect(isEnvelope(await encryptSlice("contacts", CONTACTS, NONCE))).toBe(true);
    expect(isEnvelope(CONTACTS)).toBe(false);
    expect(isEnvelope("U2FsdGVkX1+uztxG3oY+ILRYt0hX1X2gkwSe7FD6Zfk=")).toBe(false);
    expect(isEnvelope('"U2FsdGVkX1+uztxG3oY+ILRYt0hX1X2gkwSe7FD6Zfk="')).toBe(false);
    expect(isEnvelope("")).toBe(false);
  });
});
