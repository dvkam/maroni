import { type Account } from "@umami/core";
import { type Multisig } from "@umami/multisig";

import { accountsActions, multisigsActions } from "./slices";
import { type UmamiStore } from "./store";

export const addTestAccount = (store: UmamiStore, account: Account | Multisig) => {
  if (!("type" in account) || account.type === "multisig") {
    store.dispatch(multisigsActions.mockAddAccount(account));
    return;
  }

  store.dispatch(accountsActions.addAccount(account));
};

export const addTestAccounts = (store: UmamiStore, accounts: (Account | Multisig)[]) => {
  accounts.forEach(account => addTestAccount(store, account));
};

const noop = () => undefined;
export const mockToast = Object.assign(typeof jest === "undefined" ? noop : jest.fn(), {
  close: typeof jest === "undefined" ? noop : jest.fn(),
});
