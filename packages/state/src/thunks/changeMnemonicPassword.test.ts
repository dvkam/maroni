import { mockMnemonicAccount, mockSecretKeyAccount } from "@maroni/core";
import { decrypt, encrypt } from "@maroni/crypto";
import { mnemonic1, mnemonic2 } from "@maroni/test-utils";
import { generateHash } from "@maroni/tezos";

import { changeMnemonicPassword } from "./changeMnemonicPassword";
import { accountsActions } from "../slices/accounts/accounts";
import { type MaroniStore, makeStore } from "../store";
import { PASSKEY_UNLOCK_KEY } from "../utils/passkeyUnlockStorage";

const currentPassword = "currentPassword";
const newPassword = "newPassword";

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

let fingerPrint1: string;
let fingerPrint2: string;

beforeAll(async () => {
  fingerPrint1 = generateHash();
  await new Promise<void>(resolve => {
    setTimeout(resolve, 1000);
  }); // make sure the fingerprints are different
  fingerPrint2 = generateHash();
});

beforeEach(async () => {
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: fingerPrint1,
      accounts: [
        mockMnemonicAccount(0, { seedFingerPrint: fingerPrint1, label: "Mnemonic 1.1" }),
        mockMnemonicAccount(1, { seedFingerPrint: fingerPrint1, label: "Mnemonic 1.2" }),
      ],
      encryptedMnemonic: await encrypt(mnemonic1, currentPassword),
    })
  );

  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: fingerPrint2,
      accounts: [mockMnemonicAccount(4, { seedFingerPrint: fingerPrint2, label: "Mnemonic 2" })],
      encryptedMnemonic: await encrypt(mnemonic2, currentPassword),
    })
  );
});

describe("changeMnemonicPassword", () => {
  it("should update password and persist new encrypted mnemonics to store", async () => {
    const { newEncryptedMnemonics } = await store.dispatch(
      changeMnemonicPassword({ currentPassword, newPassword })
    );

    expect(store.getState().accounts.seedPhrases).toEqual(newEncryptedMnemonics);

    // For mnemonic1
    const encryptedMnemonic1 = newEncryptedMnemonics[fingerPrint1]!;
    const decryptedMnemonic1 = await decrypt(encryptedMnemonic1, newPassword);
    expect(decryptedMnemonic1).toEqual(mnemonic1);
    // For mnemonic2
    const encryptedMnemonic2 = newEncryptedMnemonics[fingerPrint2]!;
    const decryptedMnemonic2 = await decrypt(encryptedMnemonic2, newPassword);
    expect(decryptedMnemonic2).toEqual(mnemonic2);
  });

  it("should throw with old password", async () => {
    const { newEncryptedMnemonics } = await store.dispatch(
      changeMnemonicPassword({ currentPassword, newPassword })
    );

    // For mnemonic1
    const encryptedMnemonic1 = newEncryptedMnemonics[fingerPrint1]!;
    await expect(decrypt(encryptedMnemonic1, currentPassword)).rejects.toThrow(
      "Error decrypting data"
    );
    // For mnemonic2
    const encryptedMnemonic2 = newEncryptedMnemonics[fingerPrint2]!;
    await expect(decrypt(encryptedMnemonic2, currentPassword)).rejects.toThrow(
      "Error decrypting data"
    );
  });

  it("rejects without mutating seedPhrases when currentPassword is wrong", async () => {
    const previousSeedPhrases = store.getState().accounts.seedPhrases;

    await expect(
      store.dispatch(changeMnemonicPassword({ currentPassword: "wrongPassword", newPassword }))
    ).rejects.toThrow("Wrong password.");

    expect(store.getState().accounts.seedPhrases).toBe(previousSeedPhrases);
  });

  describe("passkey unlock", () => {
    it("is turned off by a password change, and the passkey manager is told", async () => {
      const signalUnknownCredential = vi.fn();
      vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
      localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));

      try {
        await store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));
      } finally {
        vi.unstubAllGlobals();
      }

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
      expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    });

    it("stays on when the current password is wrong and nothing changes", async () => {
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");

      await expect(
        store.dispatch(changeMnemonicPassword({ currentPassword: "wrongPassword", newPassword }))
      ).rejects.toThrow("Wrong password.");

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    });
  });

  describe("with accounts imported by secret key", () => {
    const secretKeyAccount = mockSecretKeyAccount(7);
    const pkh = secretKeyAccount.address.pkh;
    const secretKey = "edsk-test-secret-key";

    beforeEach(async () => {
      store.dispatch(accountsActions.addAccount(secretKeyAccount));
      store.dispatch(
        accountsActions.addSecretKey({
          pkh,
          encryptedSecretKey: await encrypt(secretKey, currentPassword),
        })
      );
    });

    it("moves the secret keys to the new password together with the mnemonics", async () => {
      await store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));

      const { secretKeys, seedPhrases } = store.getState().accounts;
      expect(await decrypt(secretKeys[pkh]!, newPassword)).toEqual(secretKey);
      await expect(decrypt(secretKeys[pkh]!, currentPassword)).rejects.toThrow(
        "Error decrypting data"
      );
      expect(await decrypt(seedPhrases[fingerPrint1]!, newPassword)).toEqual(mnemonic1);
    });

    it("works for a wallet that has no mnemonic", async () => {
      store.dispatch(accountsActions.removeMnemonicAndAccounts({ fingerPrint: fingerPrint1 }));
      store.dispatch(accountsActions.removeMnemonicAndAccounts({ fingerPrint: fingerPrint2 }));

      await store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));

      const { secretKeys, seedPhrases } = store.getState().accounts;
      expect(seedPhrases).toEqual({});
      expect(await decrypt(secretKeys[pkh]!, newPassword)).toEqual(secretKey);
    });

    it("changes nothing when one item cannot be decrypted", async () => {
      store.dispatch(
        accountsActions.addSecretKey({
          pkh,
          encryptedSecretKey: await encrypt(secretKey, "anotherPassword"),
        })
      );
      const { secretKeys, seedPhrases } = store.getState().accounts;

      await expect(
        store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }))
      ).rejects.toThrow("Wrong password.");

      expect(store.getState().accounts.seedPhrases).toBe(seedPhrases);
      expect(store.getState().accounts.secretKeys).toBe(secretKeys);
    });
  });

  it("rejects when nothing is stored under a password", async () => {
    store.dispatch(accountsActions.removeMnemonicAndAccounts({ fingerPrint: fingerPrint1 }));
    store.dispatch(accountsActions.removeMnemonicAndAccounts({ fingerPrint: fingerPrint2 }));

    await expect(
      store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }))
    ).rejects.toThrow("No password-protected accounts found");
  });
});
