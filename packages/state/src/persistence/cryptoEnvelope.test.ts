import { decryptSlice, encryptSlice, isEnvelope, unwrapNonce, wrapNonce } from "./cryptoEnvelope";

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

describe("isEnvelope", () => {
  it("recognises envelopes and nothing else", async () => {
    expect(isEnvelope(await encryptSlice("contacts", CONTACTS, NONCE))).toBe(true);
    expect(isEnvelope(CONTACTS)).toBe(false);
    expect(isEnvelope("U2FsdGVkX1+uztxG3oY+ILRYt0hX1X2gkwSe7FD6Zfk=")).toBe(false);
    expect(isEnvelope('"U2FsdGVkX1+uztxG3oY+ILRYt0hX1X2gkwSe7FD6Zfk="')).toBe(false);
    expect(isEnvelope("")).toBe(false);
  });
});
