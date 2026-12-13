import {
  DECRYPTION_ERROR,
  PASSWORD_KEY_DERIVATION,
  decryptWithAssociatedData,
  encrypt,
  encryptWithAssociatedData,
  isDecryptionError,
} from "@maroni/crypto";

import {
  STORAGE_KEY_ASSOCIATED_DATA,
  createStorageKey,
  isWrappedStorageKey,
  unwrapStorageKey,
  wrapStorageKey,
} from "./storageKey";

// Each wrap derives a key twice in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 30_000 });

const PASSWORD = "storage key password";
// The form of a wrap: the sizes and bounds `decryptWithAssociatedData` reads.
const WELL_FORMED = {
  iterations: 600_000,
  iv: "00".repeat(12),
  salt: "00".repeat(32),
  data: "00".repeat(48),
};

describe("createStorageKey", () => {
  it("is 32 random bytes as hex, a new one each time", () => {
    const key = createStorageKey();

    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(createStorageKey()).not.toBe(key);
  });
});

describe("wrapStorageKey and unwrapStorageKey", () => {
  it("wrap the key with the password at the current iteration count, and unwrap it", async () => {
    const key = createStorageKey();

    const wrapped = await wrapStorageKey(key, PASSWORD);

    expect(isWrappedStorageKey(wrapped)).toBe(true);
    expect(wrapped.iterations).toBe(PASSWORD_KEY_DERIVATION.iterations);
    expect(JSON.stringify(wrapped)).not.toContain(key);
    await expect(unwrapStorageKey(wrapped, PASSWORD)).resolves.toBe(key);
  });

  it("refuses a wrong password with the decryption error, which counts as a wrong password", async () => {
    const wrapped = await wrapStorageKey(createStorageKey(), PASSWORD);

    const failure = unwrapStorageKey(wrapped, "another password");

    await expect(failure).rejects.toThrow(DECRYPTION_ERROR);
    await expect(failure.catch((error: unknown) => isDecryptionError(error))).resolves.toBe(true);
  });

  it("binds the wrap to its associated data in both directions", async () => {
    const key = createStorageKey();
    const wrapped = await wrapStorageKey(key, PASSWORD);
    // The same key encrypted with the same password for anything else.
    const elsewhere = await encryptWithAssociatedData(key, PASSWORD, "maroni-backup/1");

    await expect(decryptWithAssociatedData(wrapped, PASSWORD, "maroni-backup/1")).rejects.toThrow(
      DECRYPTION_ERROR
    );
    await expect(unwrapStorageKey(elsewhere, PASSWORD)).rejects.toThrow(DECRYPTION_ERROR);
    await expect(
      decryptWithAssociatedData(wrapped, PASSWORD, STORAGE_KEY_ASSOCIATED_DATA)
    ).resolves.toBe(key);
  });

  it("does not open a seed phrase encrypted with the same password", async () => {
    const secret = await encrypt("a seed phrase", PASSWORD);

    await expect(
      unwrapStorageKey({ ...secret, iterations: PASSWORD_KEY_DERIVATION.iterations }, PASSWORD)
    ).rejects.toThrow(DECRYPTION_ERROR);
  });

  it("returns no wrap that does not open to the key", async () => {
    // The check that follows the wrap decrypts to something else.
    const decrypt = vi
      .spyOn(crypto.subtle, "decrypt")
      .mockResolvedValueOnce(new TextEncoder().encode("another key").buffer);

    try {
      await expect(wrapStorageKey(createStorageKey(), PASSWORD)).rejects.toThrow(
        "does not unwrap to the storage key"
      );
      expect(decrypt).toHaveBeenCalledTimes(1);
    } finally {
      decrypt.mockRestore();
    }
  });
});

describe("isWrappedStorageKey", () => {
  it.each([
    { name: "null", value: null },
    { name: "a string", value: "wrapped" },
    { name: "no iterations", value: { iv: "00", salt: "00", data: "00" } },
    { name: "a field that is not hex", value: { ...WELL_FORMED, iv: "zz".repeat(12) } },
    { name: "too few iterations", value: { ...WELL_FORMED, iterations: 599_999 } },
    { name: "too many iterations", value: { ...WELL_FORMED, iterations: 10_000_001 } },
    { name: "iterations that are not whole", value: { ...WELL_FORMED, iterations: 600_000.5 } },
    { name: "an IV of the wrong size", value: { ...WELL_FORMED, iv: "00".repeat(11) } },
    { name: "a salt of the wrong size", value: { ...WELL_FORMED, salt: "00".repeat(16) } },
    {
      name: "a ciphertext no longer than the tag",
      value: { ...WELL_FORMED, data: "00".repeat(16) },
    },
  ])("is false for $name, and does not throw", ({ value }) => {
    expect(isWrappedStorageKey(value)).toBe(false);
  });

  it("is true for the form a wrap has", () => {
    expect(isWrappedStorageKey(WELL_FORMED)).toBe(true);
  });
});
