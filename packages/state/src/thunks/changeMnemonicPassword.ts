import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { saveSecretsNow } from "../persistence/sharedSecrets";
import { type WrappedStorageKey } from "../persistence/storageKey";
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

// The desktop wallet's storage key, wrapped again with the new password, or undefined where the
// wallet has none. A current password that does not open it ends in `DECRYPTION_ERROR`.
// Loaded only then, so that the web client, which never has a storage key, does not load it.
const rewrapStorageKey = async (
  storageKey: WrappedStorageKey | undefined,
  currentPassword: string,
  newPassword: string
): Promise<WrappedStorageKey | undefined> => {
  if (storageKey === undefined) {
    return undefined;
  }
  const { unwrapStorageKey, wrapStorageKey } = await import("../persistence/storageKey");
  const rewrapped = await wrapStorageKey(
    await unwrapStorageKey(storageKey, currentPassword),
    newPassword
  );
  return rewrapped;
};

/**
 * Re-encrypts everything the wallet keeps under the master password: the seed phrases, the
 * secret keys of accounts imported by secret key and, on the desktop, the wrapped storage key, in
 * one action. A desktop wallet with only Ledger or social accounts has the storage key alone.
 *
 * Nothing is stored unless every item could be re-encrypted. In the web client it resolves only
 * once storage holds the new copy; `confirmSaved`, where given, must resolve too, once it has made
 * sure storage holds it. When either fails, the store gets the old copy back and this throws.
 */
export const changeMnemonicPassword =
  ({
    currentPassword,
    newPassword,
    confirmSaved,
  }: {
    currentPassword: string;
    newPassword: string;
    confirmSaved?: (() => Promise<void>) | undefined;
  }): MaroniThunk<
    Promise<{ newEncryptedMnemonics: EncryptedRecord; newEncryptedSecretKeys: EncryptedRecord }>
  > =>
  async (dispatch, getState) => {
    if (currentPassword === newPassword) {
      throw new CustomError("New password must be different from the current password");
    }

    const { seedPhrases, secretKeys, storageKey } = getState().accounts;

    if (
      storageKey === undefined &&
      Object.keys(seedPhrases).length === 0 &&
      Object.keys(secretKeys).length === 0
    ) {
      throw new CustomError("No password-protected accounts found");
    }

    // One submission of the current password, whatever number of secrets it has to open.
    const [newEncryptedMnemonics, newEncryptedSecretKeys, newStorageKey] =
      await withPasswordAttempt(async () =>
        Promise.all([
          reEncryptAll(seedPhrases, currentPassword, newPassword, "No encrypted mnemonic found"),
          reEncryptAll(secretKeys, currentPassword, newPassword, "No encrypted secret key found"),
          rewrapStorageKey(storageKey, currentPassword, newPassword),
        ])
      );

    dispatch(
      accountsActions.setEncryptedSecrets({
        seedPhrases: newEncryptedMnemonics,
        secretKeys: newEncryptedSecretKeys,
        ...(newStorageKey === undefined ? {} : { storageKey: newStorageKey }),
      })
    );
    // In a web tab the change is made once storage holds it, because the lock screen and the other
    // tabs read it from there. When storage does not take it, this tab keeps the copy it still has.
    try {
      await saveSecretsNow({
        seedPhrases: newEncryptedMnemonics,
        secretKeys: newEncryptedSecretKeys,
      });
      await confirmSaved?.();
    } catch (error) {
      dispatch(
        accountsActions.setEncryptedSecrets({
          seedPhrases,
          secretKeys,
          ...(storageKey === undefined ? {} : { storageKey }),
        })
      );
      throw error;
    }
    // Someone who changes the password may think the old one is known: the passkey that stood in
    // for it in this browser goes too.
    removePasskeyUnlock();
    return { newEncryptedMnemonics, newEncryptedSecretKeys };
  };
