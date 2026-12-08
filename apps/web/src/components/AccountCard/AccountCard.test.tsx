import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount, rawAccountFixture } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { AccountCard } from "./AccountCard";
import { render, screen } from "../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
const account = mockImplicitAccount(0);

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<AccountCard />", () => {
  it("renders account card without balance details", () => {
    render(<AccountCard />, { store, queryClient });

    expect(screen.getByTestId("account-tile")).toBeVisible();
    expect(screen.getByTestId("account-balance")).toBeVisible();
    expect(screen.queryByTestId("balance-details")).not.toBeInTheDocument();
    expect(screen.getByTestId("account-buttons")).toBeVisible();
  });
  it("renders account card with balance details", () => {
    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({
        address: account.address.pkh,
      }),
    ]);
    render(<AccountCard />, { store, queryClient });

    expect(screen.getByTestId("account-tile")).toBeVisible();
    expect(screen.getByTestId("account-balance")).toBeVisible();
    expect(screen.getByTestId("balance-details")).toBeVisible();
    expect(screen.getByTestId("account-buttons")).toBeVisible();
  });
});
