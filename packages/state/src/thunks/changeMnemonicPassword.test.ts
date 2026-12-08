import { mockMnemonicAccount } from "@maroni/core";
import { decrypt, encrypt } from "@maroni/crypto";
import { mnemonic1, mnemonic2 } from "@maroni/test-utils";
import { generateHash } from "@maroni/tezos";

import { changeMnemonicPassword } from "./changeMnemonicPassword";
import { accountsActions } from "../slices/accounts/accounts";
import { type MaroniStore, makeStore } from "../store";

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
  it("should update password", async () => {
    const action = await store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));
    expect(action.type).toEqual("accounts/changeMnemonicPassword/fulfilled");
    if (!changeMnemonicPassword.fulfilled.match(action)) {
      throw new Error("Expected fulfilled action");
    }

    const { newEncryptedMnemonics } = action.payload;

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
    const action = await store.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));

    expect(action.type).toEqual("accounts/changeMnemonicPassword/fulfilled");
    if (!changeMnemonicPassword.fulfilled.match(action)) {
      throw new Error("Expected fulfilled action");
    }
    const { newEncryptedMnemonics } = action.payload;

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
});
