import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount, mockMnemonicAccount, rawAccountFixture } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
} from "@maroni/state";
import { MAINNET, formatPkh } from "@maroni/tezos";

import { AccountSmallTile } from "./AccountSmallTile";
import { render, screen } from "../../mocks/testUtils";

const account = mockMnemonicAccount(1, { label: "Test account label" });

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
});

describe("<AccountSmallTile />", () => {
  it("shows account label", () => {
    render(<AccountSmallTile account={account} />, { store, queryClient });

    expect(screen.getByTestId("account-small-tile-label")).toHaveTextContent("Test account label");
  });

  it("shows formatted account address", () => {
    const account = mockImplicitAccount(1);

    render(<AccountSmallTile account={account} />, { store, queryClient });

    expect(screen.getByTestId("account-small-tile-pkh")).toHaveTextContent(
      formatPkh(account.address.pkh)
    );
  });

  it("hides empty balance", () => {
    const account = mockImplicitAccount(1);

    render(<AccountSmallTile account={account} />, { store, queryClient });

    expect(screen.queryByTestId("account-small-tile-balance")).not.toBeInTheDocument();
  });

  it("displays non-empty balance", () => {
    const account = mockImplicitAccount(1);
    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({
        address: account.address.pkh,
        balance: 1234567,
      }),
    ]);

    render(<AccountSmallTile account={account} />, { store, queryClient });

    expect(screen.getByTestId("account-small-tile-balance")).toHaveTextContent("1.234567 XTZ");
  });
});
