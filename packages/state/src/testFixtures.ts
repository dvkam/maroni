import { type QueryClient } from "@tanstack/react-query";
import { type Account, type Operation } from "@maroni/core";
import { type Multisig } from "@maroni/multisig";
import { type Address, formatPkh, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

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

/**
 * One operation of every kind a batch can hold, sent by `sender`, with the words both apps show
 * for it. The recipient and the contract are addresses the wallet does not know, so they are
 * shortened in the text.
 */
export const describeOperationExamples = (
  sender: Address
): { kind: string; operation: Operation; text: string }[] => {
  const recipient = mockImplicitAddress(5);
  const contract = mockContractAddress(0);
  const to = formatPkh(recipient.pkh);
  const at = formatPkh(contract.pkh);
  return [
    {
      kind: "a tez transfer",
      operation: { type: "tez", amount: "12500000", recipient },
      text: `Send 12.500000 XTZ to ${to}`,
    },
    {
      kind: "an FA2 transfer of a token the wallet does not know",
      operation: { type: "fa2", sender, recipient, contract, tokenId: "7", amount: "3" },
      text: `Send 3 of token 7 at ${at} to ${to}`,
    },
    {
      kind: "an FA1.2 transfer of a token the wallet does not know",
      operation: { type: "fa1.2", sender, recipient, contract, tokenId: "0", amount: "4" },
      text: `Send 4 of token 0 at ${at} to ${to}`,
    },
    {
      kind: "a delegation",
      operation: { type: "delegation", sender, recipient },
      text: `Delegate to ${to}`,
    },
    {
      kind: "an undelegation",
      operation: { type: "undelegation", sender },
      text: "End delegation",
    },
    {
      kind: "a stake",
      operation: { type: "stake", sender, amount: "2000000" },
      text: "Stake 2.000000 XTZ",
    },
    {
      kind: "an unstake",
      operation: { type: "unstake", sender, amount: "1000000" },
      text: "Unstake 1.000000 XTZ",
    },
    {
      kind: "a finalize unstake",
      operation: { type: "finalize_unstake", sender },
      text: "Finalize unstaked tez",
    },
    {
      kind: "a contract call without tez",
      operation: {
        type: "contract_call",
        contract,
        amount: "0",
        entrypoint: "mint",
        args: { int: "1" },
      },
      text: `Call mint on ${at}`,
    },
    {
      kind: "a contract call with tez",
      operation: {
        type: "contract_call",
        contract,
        amount: "1500000",
        entrypoint: "buy",
        args: { int: "1" },
      },
      text: `Call buy on ${at} with 1.500000 XTZ`,
    },
    {
      kind: "an origination",
      operation: { type: "contract_origination", sender, code: [], storage: { int: "0" } },
      text: "Create a contract",
    },
  ];
};

const noop = () => undefined;
export const mockToast = Object.assign(typeof vi === "undefined" ? noop : vi.fn(), {
  close: typeof vi === "undefined" ? noop : vi.fn(),
  update: typeof vi === "undefined" ? noop : vi.fn(),
});
