import { createAsyncThunk } from "@reduxjs/toolkit";
import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { type AccountsState } from "../slices/accounts/State";

export const changeMnemonicPassword = createAsyncThunk<
  {
    newEncryptedMnemonics: Record<string, EncryptedData | undefined>;
  },
  {
    currentPassword: string;
    newPassword: string;
  },
  { state: { accounts: AccountsState } }
>("accounts/changeMnemonicPassword", async ({ currentPassword, newPassword }, { getState }) => {
  if (currentPassword === newPassword) {
    throw new CustomError("New password must be different from the current password");
  }

  const { items: accounts, seedPhrases } = getState().accounts;

  if (accounts.filter(account => account.type === "mnemonic").length === 0) {
    throw new CustomError("No mnemonic accounts found");
  }

  const entries: [string, EncryptedData][] = await Promise.all(
    Object.entries(seedPhrases).map(
      async ([fingerprint, currentEncryptedMnemonic]): Promise<[string, EncryptedData]> => {
        if (!currentEncryptedMnemonic) {
          throw new CustomError("No encrypted mnemonic found");
        }
        try {
          // Re-encrypt mnemonic with new password
          const mnemonic = await decrypt(currentEncryptedMnemonic, currentPassword);
          const newEncryptedMnemonic = await encrypt(mnemonic, newPassword);

          return [fingerprint, newEncryptedMnemonic];
        } catch (err: unknown) {
          throw new CustomError(err instanceof Error ? err.message : String(err));
        }
      }
    )
  );

  const newEncryptedMnemonics: Record<string, EncryptedData | undefined> =
    Object.fromEntries(entries);
  return { newEncryptedMnemonics };
});
