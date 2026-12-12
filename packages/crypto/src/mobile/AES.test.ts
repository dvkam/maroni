import { mnemonic1, recoveredPhrases, umamiBackup } from "@maroni/test-utils";

import { decrypt, encrypt } from "./AES";
import { decryptWithAssociatedData, encryptWithAssociatedData } from "./associatedDataAES";
import * as mobile from "./index";
import * as web from "../index";

// The mobile AES module used to keep its count of wrong passwords in AsyncStorage. It keeps no
// count any more, so it must not load that native module at all.
vi.mock("@react-native-async-storage/async-storage", () => {
  throw new Error("The mobile crypto entry point must not import AsyncStorage");
});

// react-native-quick-crypto is a JSI native module; Node's crypto implements the same calls.
vi.mock("react-native-quick-crypto", async () => {
  const { pbkdf2Sync, webcrypto } = await import("node:crypto");
  return {
    default: {
      getRandomValues: (array: Uint8Array) => webcrypto.getRandomValues(array),
      pbkdf2Sync,
      subtle: webcrypto.subtle,
    },
  };
});

const password = "password";
const DECRYPTION_ERROR_MESSAGE = "Error decrypting data: Invalid password";
// Each key derivation is 600k PBKDF2 iterations; on CI runners several of them exceed the
// package's 10 s default.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

describe("mobile AES", () => {
  it("decrypts what it encrypted", async () => {
    const encrypted = await encrypt(mnemonic1, password);

    await expect(decrypt(encrypted, password)).resolves.toEqual(mnemonic1);
  });

  it("decrypts the v1 backup fixture", async () => {
    for (let i = 0; i < umamiBackup.recoveryPhrases.length; i++) {
      await expect(decrypt(umamiBackup.recoveryPhrases[i]!, password, "V1")).resolves.toEqual(
        recoveredPhrases[i]
      );
    }
  });

  it("keeps no count of wrong passwords", async () => {
    const encrypted = await encrypt(mnemonic1, password);

    for (let i = 0; i < 4; i++) {
      await expect(decrypt(encrypted, "wrong password")).rejects.toThrow(DECRYPTION_ERROR_MESSAGE);
    }

    // Limiting attempts happens where the user is asked for the password, not in here.
    await expect(decrypt(encrypted, password)).resolves.toEqual(mnemonic1);
  });

  it("binds associated data as the web entry point does, and reads what it encrypted", async () => {
    const encrypted = await encryptWithAssociatedData(mnemonic1, password, "maroni-backup/1");

    await expect(
      decryptWithAssociatedData(encrypted, password, "maroni-backup/1")
    ).resolves.toEqual(mnemonic1);
    await expect(decryptWithAssociatedData(encrypted, password, "maroni-backup/2")).rejects.toThrow(
      DECRYPTION_ERROR_MESSAGE
    );
    // What one entry point encrypts, the other decrypts.
    await expect(
      web.decryptWithAssociatedData(encrypted, password, "maroni-backup/1")
    ).resolves.toEqual(mnemonic1);
  });

  it("exports the same names as the web entry point, which the mobile bundler swaps it for", () => {
    expect(Object.keys(mobile).toSorted()).toEqual(Object.keys(web).toSorted());
  });
});
