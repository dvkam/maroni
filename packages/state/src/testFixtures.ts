import { type QueryClient } from "@tanstack/react-query";
import { type Account } from "@maroni/core";
import { type Multisig } from "@maroni/multisig";

import { queryKeys } from "./queries";
import { accountsActions, multisigsActions } from "./slices";
import { type MaroniStore } from "./store";

export const addTestAccount = (
  store: MaroniStore,
  account: Account | Multisig,
  queryClient?: QueryClient
) => {
  if (!("type" in account) || account.type === "multisig") {
    if ("label" in account && account.label) {
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: account.address.pkh, label: account.label })
      );
    }
    if (queryClient) {
      const network = store.getState().networks.current;
      queryClient.setQueryData<Multisig[]>(queryKeys.multisigs(network), prev => [
        ...(prev ?? []),
        account,
      ]);
    }
    return;
  }

  store.dispatch(accountsActions.addAccount(account));
};

export const addTestAccounts = (
  store: MaroniStore,
  accounts: (Account | Multisig)[],
  queryClient?: QueryClient
) => {
  accounts.forEach(account => addTestAccount(store, account, queryClient));
};

const noop = () => undefined;
export const mockToast = Object.assign(typeof vi === "undefined" ? noop : vi.fn(), {
  close: typeof vi === "undefined" ? noop : vi.fn(),
  update: typeof vi === "undefined" ? noop : vi.fn(),
});
