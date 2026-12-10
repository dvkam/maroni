import { createSlice } from "@reduxjs/toolkit";
import {
  type AccountType,
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
} from "@maroni/core";
import { type EncryptedData } from "@maroni/crypto";
import { type RawPkh } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type AccountsState } from "./State";
import { changeMnemonicPassword } from "../../thunks/changeMnemonicPassword";

export const accountsInitialState: AccountsState = {
  items: [],
  seedPhrases: {},
  secretKeys: {},
  password: "",
  alerts: {
    isSocialLoginWarningShown: false,
    isExtensionsWarningShown: false,
  },
};

/**
 * Stores accounts info.
 *
 * Actions related to adding or renaming accounts do not check for uniqueness of the account name.
 * Generate unique account names with `useGetNextAvailableAccountLabels` in `hooks/labels.ts`.
 */
export const accountsSlice = createSlice({
  name: "accounts",
  initialState: accountsInitialState,
  extraReducers: builder => {
    builder.addCase(changeMnemonicPassword.fulfilled, (state, action) => {
      const { newEncryptedMnemonics } = action.payload;
      // Only update the mnemonic in the store if the password change was successful. The account remains unchanged.
      state.seedPhrases = newEncryptedMnemonics;
    });
  },
  reducers: {
    reset: () => accountsInitialState,
    // Use useRemoveMnemonic from hooks/setAccountData.
    removeMnemonicAndAccounts: (
      state,
      { payload }: { type: string; payload: { fingerPrint: string } }
    ) => {
      const { fingerPrint } = payload;
      const newAccounts = state.items.filter(
        a => !(a.type === "mnemonic" && a.seedFingerPrint === fingerPrint)
      );
      state.items = newAccounts;
      delete state.seedPhrases[fingerPrint];
    },
    // Use useRemoveNonMnemonic from hooks/setAccountData.
    removeNonMnemonicAccounts: (
      state,
      { payload }: { type: string; payload: { accountType: AccountType } }
    ) => {
      state.items = state.items.filter(
        account => account.type === "mnemonic" || account.type !== payload.accountType
      );
      if (payload.accountType === "secret_key") {
        state.secretKeys = {};
      }
    },
    // Use useRemoveAccount from hooks/setAccountData.
    removeAccount: (
      state,
      { payload }: { type: string; payload: SocialAccount | LedgerAccount | SecretKeyAccount }
    ) => {
      state.items = state.items.filter(account => account.address.pkh !== payload.address.pkh);
      if (payload.type === "secret_key") {
        delete state.secretKeys[payload.address.pkh];
      }
    },
    // Do not call this directly, use the RenameAccount thunk
    renameAccount: (
      state,
      { payload }: { type: string; payload: { account: ImplicitAccount; newName: string } }
    ) => {
      const { account, newName } = payload;
      if (newName.length === 0) {
        throw new CustomError("Cannot rename account to an empty name.");
      }
      if (state.items.find(a => a.label === newName)) {
        throw new CustomError(
          `Cannot rename account ${account.address.pkh} to ${newName} since the name already exists.`
        );
      }
      const accountToRename = state.items.find(
        a => a.address.pkh === account.address.pkh && a.label === account.label
      );
      if (accountToRename) {
        accountToRename.label = newName;
        if (state.defaultAccount?.address.pkh === accountToRename.address.pkh) {
          state.defaultAccount.label = newName;
        }
      }
    },
    /**
     * For mnemonics used as a part of {@link ./hooks/mnemonic#useDeriveMnemonicAccount} hook (for setting unique account name).
     * */
    addAccount: (state, { payload }: { payload: ImplicitAccount }) => {
      state.items = concatUnique(state.items, [payload]);
    },
    /**
     * Creates a mnemonic group.
     * Used as a part of {@link ./hooks/mnemonic#useRestoreRevealedMnemonicAccounts} hook (for setting unique account names inside the group).
     * */
    addMnemonicAccounts: (
      state,
      {
        payload: { encryptedMnemonic, accounts, seedFingerprint },
      }: {
        type: string;
        payload: {
          seedFingerprint: string;
          encryptedMnemonic: EncryptedData;
          accounts: MnemonicAccount[];
        };
      }
    ) => {
      state.items = concatUnique(state.items, accounts);
      state.seedPhrases[seedFingerprint] = encryptedMnemonic;
    },
    addSecretKey: (
      state,
      {
        payload: { pkh, encryptedSecretKey },
      }: { payload: { encryptedSecretKey: EncryptedData; pkh: RawPkh } }
    ) => {
      state.secretKeys[pkh] = encryptedSecretKey;
    },
    setCurrent: (state, { payload: address }: { payload: RawPkh | undefined }) => {
      state.current = address;
    },
    setDefaultAccount: state => {
      const firstAccount = state.items[0];
      if (!state.defaultAccount && firstAccount) {
        state.defaultAccount = hideConfidentialData(firstAccount);
      }
    },
    setIsVerified: (
      state,
      { payload: { pkh, isVerified } }: { payload: { pkh: RawPkh; isVerified: boolean } }
    ) => {
      const account = state.items.find(item => item.address.pkh === pkh);
      if (account?.type === "mnemonic") {
        account.isVerified = isVerified;
      }
    },
    // Use useSetSocialAccountBackedUp from hooks/setAccountData.
    setBackedUpAt: (
      state,
      { payload: { pkh, backedUpAt } }: { payload: { pkh: RawPkh; backedUpAt: string } }
    ) => {
      const account = state.items.find(item => item.address.pkh === pkh);
      if (account?.type === "social") {
        account.backedUpAt = backedUpAt;
      }
    },
    // Use useRefreshSignInIdentity from hooks/setAccountData.
    setSignInIdentity: (
      state,
      { payload: { pkh, signInIdentity } }: { payload: { pkh: RawPkh; signInIdentity: string } }
    ) => {
      const account = state.items.find(item => item.address.pkh === pkh);
      if (account?.type === "social") {
        account.signInIdentity = signInIdentity;
      }
    },
    setPassword: (state, { payload }: { payload: string }) => {
      state.password = payload;
    },
    setAlerts: (
      state,
      { payload }: { payload: { key: keyof AccountsState["alerts"]; value: boolean } }
    ) => {
      state.alerts = {
        ...state.alerts,
        [payload.key]: payload.value,
      };
    },
  },
});

const concatUnique = (existingAccounts: ImplicitAccount[], newAccounts: ImplicitAccount[]) => {
  newAccounts.forEach(newAccount => {
    if (
      existingAccounts.some(
        existingAccount => existingAccount.address.pkh === newAccount.address.pkh
      )
    ) {
      throw new CustomError(
        `Can't add account with address ${newAccount.address.pkh} because it already exists.`
      );
    }
  });

  return [...existingAccounts, ...newAccounts];
};

function hideConfidentialData(acct: ImplicitAccount): ImplicitAccount {
  const account = { ...acct };
  if (account.type === "social") {
    // The default account is stored unencrypted; it must not carry the sign-in email.
    delete account.signInIdentity;
    if (account.label.includes("@")) {
      account.label =
        account.label.slice(0, 2) + "..." + account.label.slice(account.label.indexOf("@"));
    }
  }
  account.pk = "********";

  return account;
}

export const accountsActions = accountsSlice.actions;
