import {
  type AccountType,
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
} from "@maroni/core";
import { type EncryptedData, type IteratedEncryptedData } from "@maroni/crypto";
import { type RawPkh } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type AccountsState } from "./State";
import { type ActionLike, createEmptyAction, createPayloadAction } from "../actionCreator";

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

export const accountsActions = {
  // Keeps the `storageKey`: without it the desktop wallet stored on disk never opens again.
  reset: createEmptyAction("accounts/reset"),
  // Replaces everything stored under the master password in one step, so a password change
  // can never leave some of it under the old password. The accounts remain unchanged. A
  // `storageKey` is replaced only when the payload carries one.
  setEncryptedSecrets: createPayloadAction<{
    seedPhrases: Record<string, EncryptedData | undefined>;
    secretKeys: Record<RawPkh, EncryptedData | undefined>;
    storageKey?: IteratedEncryptedData;
  }>("accounts/setEncryptedSecrets"),
  // Desktop only: the wrapped key of the stored wallet; see `AccountsState.storageKey`.
  setStorageKey: createPayloadAction<IteratedEncryptedData>("accounts/setStorageKey"),
  // Use useRemoveMnemonic from hooks/setAccountData.
  removeMnemonicAndAccounts: createPayloadAction<{ fingerPrint: string }>(
    "accounts/removeMnemonicAndAccounts"
  ),
  // Use useRemoveNonMnemonic from hooks/setAccountData.
  removeNonMnemonicAccounts: createPayloadAction<{ accountType: AccountType }>(
    "accounts/removeNonMnemonicAccounts"
  ),
  // Use useRemoveAccount from hooks/setAccountData.
  removeAccount: createPayloadAction<SocialAccount | LedgerAccount | SecretKeyAccount>(
    "accounts/removeAccount"
  ),
  // Do not call this directly, use the RenameAccount thunk
  renameAccount: createPayloadAction<{ account: ImplicitAccount; newName: string }>(
    "accounts/renameAccount"
  ),
  /**
   * For mnemonics used as a part of {@link ./hooks/mnemonic#useDeriveMnemonicAccount} hook (for setting unique account name).
   * */
  addAccount: createPayloadAction<ImplicitAccount>("accounts/addAccount"),
  /**
   * Creates a mnemonic group.
   * Used as a part of {@link ./hooks/mnemonic#useRestoreRevealedMnemonicAccounts} hook (for setting unique account names inside the group).
   * */
  addMnemonicAccounts: createPayloadAction<{
    seedFingerprint: string;
    encryptedMnemonic: EncryptedData;
    accounts: MnemonicAccount[];
  }>("accounts/addMnemonicAccounts"),
  addSecretKey: createPayloadAction<{ encryptedSecretKey: EncryptedData; pkh: RawPkh }>(
    "accounts/addSecretKey"
  ),
  setCurrent: createPayloadAction<RawPkh | undefined>("accounts/setCurrent"),
  setDefaultAccount: createEmptyAction("accounts/setDefaultAccount"),
  setIsVerified: createPayloadAction<{ pkh: RawPkh; isVerified: boolean }>(
    "accounts/setIsVerified"
  ),
  // Use useSetSocialAccountBackedUp from hooks/setAccountData.
  setBackedUpAt: createPayloadAction<{ pkh: RawPkh; backedUpAt: string }>("accounts/setBackedUpAt"),
  // Use useRefreshSignInIdentity from hooks/setAccountData.
  setSignInIdentity: createPayloadAction<{ pkh: RawPkh; signInIdentity: string }>(
    "accounts/setSignInIdentity"
  ),
  setPassword: createPayloadAction<string>("accounts/setPassword"),
  setAlerts: createPayloadAction<{ key: keyof AccountsState["alerts"]; value: boolean }>(
    "accounts/setAlerts"
  ),
};

/**
 * Stores accounts info.
 *
 * Actions related to adding or renaming accounts do not check for uniqueness of the account name.
 * Generate unique account names with `useGetNextAvailableAccountLabels` in `hooks/labels.ts`.
 */
const accountsReducer = (
  state: AccountsState = accountsInitialState,
  action: ActionLike
): AccountsState => {
  if (accountsActions.reset.match(action)) {
    return keepStorageKey(state, accountsInitialState);
  }

  if (accountsActions.setEncryptedSecrets.match(action)) {
    const { seedPhrases, secretKeys, storageKey } = action.payload;
    return {
      ...state,
      seedPhrases,
      secretKeys,
      ...(storageKey === undefined ? {} : { storageKey }),
    };
  }

  if (accountsActions.setStorageKey.match(action)) {
    return { ...state, storageKey: action.payload };
  }

  if (accountsActions.removeMnemonicAndAccounts.match(action)) {
    const { fingerPrint } = action.payload;
    const { [fingerPrint]: _removed, ...restSeedPhrases } = state.seedPhrases;
    return {
      ...state,
      items: state.items.filter(a => !(a.type === "mnemonic" && a.seedFingerPrint === fingerPrint)),
      seedPhrases: restSeedPhrases,
    };
  }

  if (accountsActions.removeNonMnemonicAccounts.match(action)) {
    const { accountType } = action.payload;
    return {
      ...state,
      items: state.items.filter(
        account => account.type === "mnemonic" || account.type !== accountType
      ),
      secretKeys: accountType === "secret_key" ? {} : state.secretKeys,
    };
  }

  if (accountsActions.removeAccount.match(action)) {
    const payload = action.payload;
    const items = state.items.filter(account => account.address.pkh !== payload.address.pkh);
    if (payload.type === "secret_key") {
      const { [payload.address.pkh]: _removed, ...restSecretKeys } = state.secretKeys;
      return {
        ...state,
        items,
        secretKeys: restSecretKeys,
      };
    }
    return {
      ...state,
      items,
    };
  }

  if (accountsActions.renameAccount.match(action)) {
    const { account, newName } = action.payload;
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
    if (!accountToRename) {
      return state;
    }

    const items = state.items.map(item =>
      item === accountToRename ? { ...item, label: newName } : item
    );
    const defaultAccount =
      state.defaultAccount?.address.pkh === accountToRename.address.pkh
        ? { ...state.defaultAccount, label: newName }
        : state.defaultAccount;

    return {
      ...state,
      items,
      ...(defaultAccount !== undefined ? { defaultAccount } : {}),
    };
  }

  if (accountsActions.addAccount.match(action)) {
    return {
      ...state,
      items: concatUnique(state.items, [action.payload]),
    };
  }

  if (accountsActions.addMnemonicAccounts.match(action)) {
    const { encryptedMnemonic, accounts, seedFingerprint } = action.payload;
    return {
      ...state,
      items: concatUnique(state.items, accounts),
      seedPhrases: {
        ...state.seedPhrases,
        [seedFingerprint]: encryptedMnemonic,
      },
    };
  }

  if (accountsActions.addSecretKey.match(action)) {
    const { pkh, encryptedSecretKey } = action.payload;
    return {
      ...state,
      secretKeys: {
        ...state.secretKeys,
        [pkh]: encryptedSecretKey,
      },
    };
  }

  if (accountsActions.setCurrent.match(action)) {
    return {
      ...state,
      current: action.payload,
    };
  }

  if (accountsActions.setDefaultAccount.match(action)) {
    const firstAccount = state.items[0];
    if (!state.defaultAccount && firstAccount) {
      return {
        ...state,
        defaultAccount: hideConfidentialData(firstAccount),
      };
    }
    return state;
  }

  if (accountsActions.setIsVerified.match(action)) {
    const { pkh, isVerified } = action.payload;
    const index = state.items.findIndex(
      item => item.address.pkh === pkh && item.type === "mnemonic"
    );
    if (index === -1) {
      return state;
    }
    return {
      ...state,
      items: state.items.map((item, idx) =>
        idx === index && item.type === "mnemonic" ? { ...item, isVerified } : item
      ),
    };
  }

  if (accountsActions.setBackedUpAt.match(action)) {
    const { pkh, backedUpAt } = action.payload;
    const index = state.items.findIndex(item => item.address.pkh === pkh && item.type === "social");
    if (index === -1) {
      return state;
    }
    return {
      ...state,
      items: state.items.map((item, idx) =>
        idx === index && item.type === "social" ? { ...item, backedUpAt } : item
      ),
    };
  }

  if (accountsActions.setSignInIdentity.match(action)) {
    const { pkh, signInIdentity } = action.payload;
    const index = state.items.findIndex(item => item.address.pkh === pkh && item.type === "social");
    if (index === -1) {
      return state;
    }
    return {
      ...state,
      items: state.items.map((item, idx) =>
        idx === index && item.type === "social" ? { ...item, signInIdentity } : item
      ),
    };
  }

  if (accountsActions.setPassword.match(action)) {
    return {
      ...state,
      password: action.payload,
    };
  }

  if (accountsActions.setAlerts.match(action)) {
    return {
      ...state,
      alerts: {
        ...state.alerts,
        [action.payload.key]: action.payload.value,
      },
    };
  }

  return state;
};

/**
 * `next` with the `storageKey` of `previous`, if it had one. Every way of emptying the accounts
 * slice goes through here, so that the desktop wallet's wrapped key survives it.
 */
export const keepStorageKey = (
  previous: AccountsState | undefined,
  next: AccountsState
): AccountsState =>
  previous?.storageKey === undefined ? next : { ...next, storageKey: previous.storageKey };

export const accountsSlice = {
  name: "accounts" as const,
  reducer: accountsReducer,
  actions: accountsActions,
};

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
  if (acct.type !== "social") {
    return { ...acct, pk: "********" };
  }

  // The default account is stored unencrypted; it must not carry the sign-in email.
  const { signInIdentity: _signInIdentity, ...account } = acct;
  const label = account.label.includes("@")
    ? account.label.slice(0, 2) + "..." + account.label.slice(account.label.indexOf("@"))
    : account.label;

  return {
    ...account,
    label,
    pk: "********",
  };
}
