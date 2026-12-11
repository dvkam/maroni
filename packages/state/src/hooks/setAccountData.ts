import { type Curves } from "@taquito/signer";
import {
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
  getSignInIdentity,
} from "@maroni/core";
import { decrypt, encrypt } from "@maroni/crypto";
import { type IDP } from "@maroni/social-auth";
import { derivePublicKeyPair, getDerivationPathNextIndex, makeDerivationPath } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { useCallback } from "react";

import {
  useGetAccountsByFingerPrint,
  useGetAccountsByType,
  useImplicitAccounts,
  useSeedPhrases,
} from "./getAccountData";
import { useGetNextAvailableAccountLabels } from "./labels";
import { useRestoreRevealedMnemonicAccounts } from "./mnemonic";
import { useSelectedNetwork } from "./network";
import { useRemoveDependenciesAndMultisigs } from "./removeAccountDependencies";
import { useAppDispatch } from "./useAppDispatch";
import { accountsActions } from "../slices";
import { restoreFromSecretKey } from "../thunks";
import { withPasswordAttempt } from "../utils/passwordAttempts";

const { removeMnemonicAndAccounts, removeNonMnemonicAccounts, addAccount } = accountsActions;

/**
 * Restores accounts from a mnemonic group when it's being added by an existing seedphrase.
 *
 * Creates some revealed mnemonic accounts matching given {@link derivationPath},
 * or, if no accounts were revealed, an account with the smallest derivation path (accountIndex = 0).
 * Check {@link useRestoreRevealedMnemonicAccounts} for logic of restoring revealed accounts.
 *
 * Restored accounts and their encrypted mnemonic are added to the {@link accountsSlice}.
 *
 * @param mnemonic - Space separated words making a BIP39 seed phrase.
 * @param password - User's password, used for encrypting mnemonic.
 * @param derivationPathTemplate - Path pattern for the account group that's being added.
 * @param label - Account group prefix.
 */
export const useRestoreFromMnemonic = () => {
  const network = useSelectedNetwork();
  const restoreRevealedMnemonicAccounts = useRestoreRevealedMnemonicAccounts();
  const dispatch = useAppDispatch();

  return async ({
    mnemonic,
    password,
    derivationPathTemplate,
    derivationPath,
    label,
    curve,
    isVerified = true,
  }: {
    mnemonic: string;
    password: string;
    derivationPath?: string;
    derivationPathTemplate: string;
    label: string;
    curve: Curves;
    isVerified?: boolean;
  }) => {
    const accounts = await restoreRevealedMnemonicAccounts({
      mnemonic,
      network,
      derivationPathTemplate,
      ...(derivationPath !== undefined ? { derivationPath } : {}),
      label,
      curve,
      isVerified,
    });
    const encryptedMnemonic = await encrypt(mnemonic, password);

    const firstAccount = accounts[0];
    if (!firstAccount) {
      throw new CustomError("No accounts derived from mnemonic");
    }

    dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: firstAccount.seedFingerPrint,
        accounts,
        encryptedMnemonic,
      })
    );

    return accounts;
  };
};

/**
 * Adds account to a mnemonic group.
 *
 * The account is not guaranteed to not been used before.
 * It could have been revealed (and used) in the past, but skipped after deleting a group and restoring it after.
 *
 * New account is added to the {@link accountsSlice}.
 *
 * @param fingerPrint - Hash of the mnemonic. Generated with {@link generateHash}. We use it to group together accounts derived from the same mnemonic
 * @param password - User's password, used for decrypting the mnemonic.
 * @param label - Account name prefix, used to create a unique account name.
 * @param derivationPath - Derivation path for the account that's being added.
 */
export const useDeriveMnemonicAccount = () => {
  const encryptedMnemonics = useSeedPhrases();
  const implicitAccounts = useImplicitAccounts();
  const getNextAvailableAccountLabels = useGetNextAvailableAccountLabels();
  const dispatch = useAppDispatch();

  return async ({
    fingerPrint,
    password,
    label,
    derivationPath,
    curve,
  }: {
    fingerPrint: string;
    password: string;
    label: string;
    derivationPath?: string;
    curve?: Curves;
  }) => {
    const encryptedSeedphrase = encryptedMnemonics[fingerPrint];
    if (!encryptedSeedphrase) {
      throw new CustomError(`No seedphrase found with fingerprint: ${fingerPrint}`);
    }
    const seedphrase = await withPasswordAttempt(async () =>
      decrypt(encryptedSeedphrase, password)
    );

    const existingGroupAccounts = implicitAccounts.filter(
      (acc): acc is MnemonicAccount =>
        acc.type === "mnemonic" && acc.seedFingerPrint === fingerPrint
    );
    const firstGroupAccount = existingGroupAccounts[0];
    const lastGroupAccount = existingGroupAccounts[existingGroupAccounts.length - 1];
    if (!firstGroupAccount || !lastGroupAccount) {
      throw new CustomError(`No accounts found for seedphrase fingerprint: ${fingerPrint}`);
    }
    // Newly derived accounts use a derivation path in the same pattern as the first account
    const { derivationPathTemplate, curve: existingCurve } = firstGroupAccount;

    // We can only delete the whole group, so skipped indexes are not possible.
    const nextIndex = getDerivationPathNextIndex(
      lastGroupAccount.derivationPath,
      derivationPathTemplate
    );

    const nextDerivationPath = makeDerivationPath(
      derivationPathTemplate,
      nextIndex,
      derivationPath
    );
    const nextCurve = curve ?? existingCurve;

    const { pk, pkh } = await derivePublicKeyPair(seedphrase, nextDerivationPath, nextCurve);

    const uniqueLabel = getNextAvailableAccountLabels(label, 1)[0] ?? label;
    const account: MnemonicAccount = {
      type: "mnemonic",
      curve: nextCurve,
      pk,
      address: { type: "implicit", pkh },
      derivationPath: nextDerivationPath,
      seedFingerPrint: fingerPrint,
      derivationPathTemplate,
      label: uniqueLabel,
      isVerified: true,
    };

    dispatch(accountsActions.addAccount(account));

    return account;
  };
};

export const useRestoreFromSecretKey = () => {
  const dispatch = useAppDispatch();

  return async (secretKey: string, password: string, label: string) =>
    dispatch(
      restoreFromSecretKey({
        secretKey,
        password,
        label,
      })
    );
};

export const useRestoreLedger = () => {
  const dispatch = useAppDispatch();

  return (account: LedgerAccount) => dispatch(addAccount(account));
};

export const useRestoreSocial = () => {
  const dispatch = useAppDispatch();

  return useCallback(
    (pk: string, pkh: string, label: string, idp: IDP, signInIdentity?: string) => {
      const account: SocialAccount = {
        type: "social",
        pk: pk,
        address: { type: "implicit", pkh },
        idp,
        label,
        ...(signInIdentity ? { signInIdentity } : {}),
      };
      dispatch(addAccount(account));
    },
    [dispatch]
  );
};

/**
 * Records who signed in after a later social sign-in (signing, key backup), so that accounts
 * added before the identity was stored, or whose email changed, show the current one.
 *
 * Only the identity is stored, and only when the sign-in opened this very account: `signedIn.pkh`
 * must be the address derived from the key the sign-in returned.
 */
export const useRefreshSignInIdentity = () => {
  const dispatch = useAppDispatch();

  return useCallback(
    (
      account: SocialAccount,
      signedIn: { pkh: string; email?: string | undefined; name?: string | undefined }
    ) => {
      const signInIdentity = getSignInIdentity(signedIn);
      if (
        signedIn.pkh !== account.address.pkh ||
        signInIdentity === undefined ||
        signInIdentity === account.signInIdentity
      ) {
        return;
      }
      dispatch(accountsActions.setSignInIdentity({ pkh: signedIn.pkh, signInIdentity }));
    },
    [dispatch]
  );
};

/**
 * Records that the user saved a social account's secret key outside the wallet.
 * Only the time is stored, never the key.
 */
export const useSetSocialAccountBackedUp = () => {
  const dispatch = useAppDispatch();

  return useCallback(
    (pkh: string, backedUpAt: Date = new Date()) =>
      dispatch(accountsActions.setBackedUpAt({ pkh, backedUpAt: backedUpAt.toISOString() })),
    [dispatch]
  );
};

/**
 * Hook for removing all accounts from mnemonic group by a given fingerprint.
 *
 * Also removes accounts' dependencies and obsolete multisigs.
 */
export const useRemoveMnemonic = () => {
  const dispatch = useAppDispatch();
  const getAccountsByFingerPrint = useGetAccountsByFingerPrint();
  const removeDependenciesAndMultisigs = useRemoveDependenciesAndMultisigs();

  return (fingerPrint: string) => {
    removeDependenciesAndMultisigs(getAccountsByFingerPrint(fingerPrint));

    dispatch(
      removeMnemonicAndAccounts({
        fingerPrint,
      })
    );
  };
};

/**
 * Hook for removing all accounts of a given type.
 *
 * Also removes accounts' dependencies and obsolete multisigs.
 */
export const useRemoveNonMnemonic = () => {
  const dispatch = useAppDispatch();
  const getAccountsByType = useGetAccountsByType();
  const removeDependenciesAndMultisigs = useRemoveDependenciesAndMultisigs();

  return (accountType: ImplicitAccount["type"]) => {
    removeDependenciesAndMultisigs(getAccountsByType(accountType));

    dispatch(
      removeNonMnemonicAccounts({
        accountType,
      })
    );
  };
};

/**
 * Hook for removing single account.
 *
 * Also removes account's dependencies and obsolete multisigs.
 */
export const useRemoveAccount = () => {
  const dispatch = useAppDispatch();
  const removeDependenciesAndMultisigs = useRemoveDependenciesAndMultisigs();

  return (account: SocialAccount | LedgerAccount | SecretKeyAccount) => {
    removeDependenciesAndMultisigs([account]);

    dispatch(accountsActions.removeAccount(account));
  };
};
