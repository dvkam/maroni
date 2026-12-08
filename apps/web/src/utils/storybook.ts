import { type QueryClient } from "@tanstack/react-query";
import {
  type ImplicitAccount,
  mockImplicitAccount,
  mockSocialAccount,
  rawAccountFixture,
} from "@maroni/core";
import { type IDP } from "@maroni/social-auth";
import { type MaroniStore, addTestAccount, setAccountStatesData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

export const mockAccountTypes = [
  "mnemonic",
  "ledger",
  "secret_key",
  "social_google",
  "social_facebook",
  "social_twitter",
  "social_reddit",
  "social_email",
] as const;
export type MockAccountType = (typeof mockAccountTypes)[number];

export const mockAccount = ({
  label,
  balance,
  store,
  queryClient,
  accountType,
}: {
  label: string;
  store: MaroniStore;
  queryClient?: QueryClient;
  balance: number;
  accountType: MockAccountType;
}): ImplicitAccount => {
  let account: ImplicitAccount;

  if (accountType.includes("social")) {
    const [_, idp] = accountType.split("_");
    account = mockSocialAccount(0, label, idp as IDP);
  } else {
    account = mockImplicitAccount(0, accountType as ImplicitAccount["type"], "", label);
  }

  addTestAccount(store, account);

  if (balance > -1 && queryClient) {
    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({
        address: account.address.pkh,
        balance,
      }),
    ]);
  }
  return account;
};
