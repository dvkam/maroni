import { mnemonic1, recoveredPhrases, umamiBackup } from "@maroni/test-utils";

import { decrypt, encrypt } from "./AES";

const password = "password";

const DECRYPTION_ERROR_MESSAGE = "Error decrypting data: Invalid password";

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
