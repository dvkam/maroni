import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { accountsActions } from "../slices/accounts/accounts";
import { type MaroniThunk } from "../store";
import { removePasskeyUnlock } from "../utils/passkeyUnlockStorage";
import { withPasswordAttempt } from "../utils/passwordAttempts";

type EncryptedRecord = Record<string, EncryptedData | undefined>;

const reEncryptAll = async (
  record: EncryptedRecord,
  currentPassword: string,
  newPassword: string,
  missingMessage: string
): Promise<EncryptedRecord> => {
  const entries: [string, EncryptedData][] = await Promise.all(
    Object.entries(record).map(
      async ([key, currentEncrypted]): Promise<[string, EncryptedData]> => {
        if (!currentEncrypted) {
          throw new CustomError(missingMessage);
        }
        try {
          const secret = await decrypt(currentEncrypted, currentPassword);
          return [key, await encrypt(secret, newPassword)];
        } catch (err: unknown) {
          throw new CustomError(err instanceof Error ? err.message : String(err));
        }
      }
    )
  );

  return Object.fromEntries(entries);
};

/**
 * Re-encrypts everything the wallet keeps under the master password: the seed phrases
 * and the secret keys of accounts imported by secret key.
 *
 * Nothing is stored unless every item could be re-encrypted.
 */
export const changeMnemonicPassword =
  ({
    currentPassword,
    newPassword,
  }: {
    currentPassword: string;
    newPassword: string;
  }): MaroniThunk<
    Promise<{ newEncryptedMnemonics: EncryptedRecord; newEncryptedSecretKeys: EncryptedRecord }>
  > =>
  async (dispatch, getState) => {
    if (currentPassword === newPassword) {
      throw new CustomError("New password must be different from the current password");
    }

    const { seedPhrases, secretKeys } = getState().accounts;

    if (Object.keys(seedPhrases).length === 0 && Object.keys(secretKeys).length === 0) {
      throw new CustomError("No password-protected accounts found");
    }

    // One submission of the current password, whatever number of secrets it has to open.
    const [newEncryptedMnemonics, newEncryptedSecretKeys] = await withPasswordAttempt(async () =>
      Promise.all([
        reEncryptAll(seedPhrases, currentPassword, newPassword, "No encrypted mnemonic found"),
        reEncryptAll(secretKeys, currentPassword, newPassword, "No encrypted secret key found"),
      ])
    );

    dispatch(
      accountsActions.setEncryptedSecrets({
        seedPhrases: newEncryptedMnemonics,
        secretKeys: newEncryptedSecretKeys,
      })
    );
    // Someone who changes the password may think the old one is known: the passkey that stood in
    // for it in this browser goes too.
    removePasskeyUnlock();
    return { newEncryptedMnemonics, newEncryptedSecretKeys };
  };
