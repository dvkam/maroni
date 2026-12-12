import { mnemonic1, recoveredPhrases, umamiBackup } from "@maroni/test-utils";

import { decrypt, encrypt } from "./AES";
import { decryptWithAssociatedData, encryptWithAssociatedData } from "./associatedDataAES";
import {
  MAX_KEY_DERIVATION_ITERATIONS,
  MIN_KEY_DERIVATION_ITERATIONS,
  UnreadableEncryptedDataError,
} from "./encryptedDataChecks";
import { PASSWORD_KEY_DERIVATION, derivePasswordBasedKeyV2 } from "./KDF";
import { type IteratedEncryptedData } from "./types";

const password = "password";

const DECRYPTION_ERROR_MESSAGE = "Error decrypting data: Invalid password";

// Each key derivation is 600k PBKDF2 iterations; several of them exceed the default on CI runners.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

// The error a call ends in.
const failureOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("Expected a failure");
    },
    (error: unknown) => error
  );

// What encryptWithAssociatedData makes, with the key derived in another number of iterations.
const encryptAtIterations = async (
  iterations: number,
  data: string,
  secret: string,
  associatedData: string
): Promise<IteratedEncryptedData> => {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derivePasswordBasedKeyV2(secret, salt, iterations);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(associatedData) },
    key,
    new TextEncoder().encode(data)
  );
  return {
    iterations,
    iv: Buffer.from(iv).toString("hex"),
    salt: Buffer.from(salt).toString("hex"),
    data: Buffer.from(encrypted).toString("hex"),
  };
};

describe("key derivation bounds", () => {
  it("keep the floor at the lowest count ever written, whatever the current count is", () => {
    // Backup files were first written with 600,000 iterations. Raising this floor would make
    // them unreadable.
    expect(MIN_KEY_DERIVATION_ITERATIONS).toBe(600_000);
    expect(MAX_KEY_DERIVATION_ITERATIONS).toBe(10_000_000);
    // New data is encrypted with the current count, which must stay within the bounds.
    expect(PASSWORD_KEY_DERIVATION.iterations).toBeGreaterThanOrEqual(
      MIN_KEY_DERIVATION_ITERATIONS
    );
    expect(PASSWORD_KEY_DERIVATION.iterations).toBeLessThanOrEqual(MAX_KEY_DERIVATION_ITERATIONS);
  });

  it("leave the current derivation, which callers use without passing a count, as it was", async () => {
    const key = await derivePasswordBasedKeyV2(password, new Uint8Array(32));

    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  });
});

describe("AES with associated data", () => {
  const associatedData = "maroni-backup/1";
  let encrypted: IteratedEncryptedData;

  beforeAll(async () => {
    encrypted = await encryptWithAssociatedData(mnemonic1, password, associatedData);
  });

  it("decrypts what it encrypted, and names the iterations of the current derivation", async () => {
    expect(encrypted.iterations).toBe(PASSWORD_KEY_DERIVATION.iterations);
    expect(encrypted.iv).toMatch(/^[0-9a-f]{24}$/);
    expect(encrypted.salt).toMatch(/^[0-9a-f]{64}$/);

    await expect(decryptWithAssociatedData(encrypted, password, associatedData)).resolves.toBe(
      mnemonic1
    );
  });

  it("fails with a wrong password, as decrypt does", async () => {
    await expect(
      decryptWithAssociatedData(encrypted, `wrong ${password}`, associatedData)
    ).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("fails when a byte of the ciphertext is changed", async () => {
    const last = encrypted.data.slice(-2);
    const changed = `${encrypted.data.slice(0, -2)}${last === "00" ? "01" : "00"}`;

    await expect(
      decryptWithAssociatedData({ ...encrypted, data: changed }, password, associatedData)
    ).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it.each(["maroni-backup/2", "other-format/1", ""])(
    "fails with other associated data (%j), so the data cannot be relabelled",
    async other => {
      await expect(decryptWithAssociatedData(encrypted, password, other)).rejects.toThrow(
        DECRYPTION_ERROR_MESSAGE
      );
    }
  );

  it("cannot be decrypted by decrypt, which uses no associated data", async () => {
    await expect(decrypt(encrypted, password)).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("derives the key in the iterations the data names", async () => {
    // A key derived in one more iteration is another key.
    await expect(
      decryptWithAssociatedData(
        { ...encrypted, iterations: encrypted.iterations + 1 },
        password,
        associatedData
      )
    ).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("reads data encrypted at another count within the bounds, as a later version may write", async () => {
    const at700k = await encryptAtIterations(700_000, mnemonic1, password, associatedData);

    await expect(decryptWithAssociatedData(at700k, password, associatedData)).resolves.toBe(
      mnemonic1
    );
    await expect(
      decryptWithAssociatedData({ ...at700k, iterations: 600_000 }, password, associatedData)
    ).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it.each([
    ["fewer than the floor", MIN_KEY_DERIVATION_ITERATIONS - 1],
    ["the old derivation's", 10_000],
    ["no", 0],
    ["negative", -600_000],
    ["more than the most allowed", MAX_KEY_DERIVATION_ITERATIONS + 1],
    ["a fraction of", 600_000.5],
    ["NaN", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
  ])("refuses %s iterations before trying the password", async (_, iterations) => {
    const failure = await failureOf(
      decryptWithAssociatedData({ ...encrypted, iterations }, password, associatedData)
    );

    expect(failure).toBeInstanceOf(UnreadableEncryptedDataError);
    expect(failure).toMatchObject({
      message: "Unreadable encrypted data: key derivation iterations out of bounds.",
    });
  });

  it.each([
    ["an IV that is not hex", { iv: "zz".repeat(12) }],
    ["an IV of the wrong size", { iv: "00".repeat(16) }],
    ["a salt of odd length", { salt: "0".repeat(63) }],
    ["an empty salt", { salt: "" }],
    ["data shorter than the tag", { data: "00".repeat(15) }],
    ["data that is not a string", { data: 12 }],
    ["no IV", { iv: undefined }],
    ["a salt that is an object", { salt: { length: 32 } }],
    ["iterations that are a string", { iterations: "600000" }],
  ])("refuses %s with its own typed error, and nothing else", async (_, fields) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- fields as a file this code did not make may hold them
    const malformed = { ...encrypted, ...fields } as unknown as IteratedEncryptedData;

    const failure = await failureOf(decryptWithAssociatedData(malformed, password, associatedData));

    expect(failure).toBeInstanceOf(UnreadableEncryptedDataError);
  });

  it("uses a fresh salt and IV each time", async () => {
    const again = await encryptWithAssociatedData(mnemonic1, password, associatedData);

    expect(again.salt).not.toBe(encrypted.salt);
    expect(again.iv).not.toBe(encrypted.iv);
    expect(again.data).not.toBe(encrypted.data);
  });
});

describe("AES", () => {
  it("encryption and decryption works", async () => {
    const encrypted = await encrypt(mnemonic1, password);
    const decrypted = await decrypt(encrypted, password);

    expect(decrypted).toEqual(mnemonic1);
  });

  it("decrypts from v1 backup file", async () => {
    for (let i = 0; i < umamiBackup.recoveryPhrases.length; i++) {
      const encrypted = umamiBackup.recoveryPhrases[i]!;
      const expected = recoveredPhrases[i];
      const decrypted = await decrypt(encrypted, "password", "V1");
      expect(decrypted).toEqual(expected);
    }
  });

  it("V1 decryption fails with V2 encryption", async () => {
    const encrypted = await encrypt(mnemonic1, password);

    await expect(decrypt(encrypted, password, "V1")).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("fails the decryption with cyclic password", async () => {
    // Used to work in V1. Now it fails.
    const encrypted = await encrypt(mnemonic1, "abc");

    await expect(decrypt(encrypted, "abcabc")).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("fails the decryption with wrong password", async () => {
    const encrypted = await encrypt(mnemonic1, password);

    await expect(decrypt(encrypted, `wrong ${password}`)).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
  });

  it("keeps no count of wrong passwords and stores nothing", async () => {
    const encrypted = await encrypt(mnemonic1, password);
    const storedBefore = localStorage.length;

    for (let i = 0; i < 4; i++) {
      await expect(decrypt(encrypted, "wrong password")).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
    }

    // Limiting attempts happens where the user is asked for the password, not in here.
    await expect(decrypt(encrypted, password)).resolves.toEqual(mnemonic1);
    expect(localStorage).toHaveLength(storedBefore);
  });

  it("can decrypt several items with a wrong password at once without interfering", async () => {
    const encrypted = await Promise.all([1, 2, 3].map(async () => encrypt(mnemonic1, password)));

    const results = await Promise.allSettled(
      encrypted.map(async item => decrypt(item, "wrong password"))
    );

    expect(results.map(({ status }) => status)).toEqual(["rejected", "rejected", "rejected"]);
    await expect(decrypt(encrypted[0]!, password)).resolves.toEqual(mnemonic1);
  });
});
