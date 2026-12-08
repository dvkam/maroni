import { type QueryClient } from "@tanstack/react-query";
import { within } from "@testing-library/react";
import { mockImplicitAccount, mockNFTRaw } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  setTokenBalancesData,
} from "@maroni/state";
import { MAINNET, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { NFTs } from "./NFTs";
import { act, render, screen, userEvent } from "../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
const account = mockImplicitAccount(0);
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<NFTs />", () => {
  it("renders an empty message if the account has no NFTs", () => {
    render(<NFTs />, { store, queryClient });

    const emptyMessage = screen.getByTestId("empty-state-message");

    expect(emptyMessage).toBeVisible();
    expect(emptyMessage).toHaveTextContent(
      "Explore and purchase unique digital assets to start your collection."
    );
  });

  it("renders the total count of NFTs", () => {
    const nftBalances = [
      mockNFTRaw(0, account.address.pkh, { balance: 1 }),
      mockNFTRaw(1, account.address.pkh, { balance: 5 }),
    ];
    setTokenBalancesData(queryClient, MAINNET, nftBalances);
    mergeTokensData(
      queryClient,
      MAINNET,
      nftBalances.map(b => b.token)
    );

    render(<NFTs />, { store, queryClient });

    expect(screen.getByTestId("total-count")).toHaveTextContent("6");
  });

  it("renders all NFTs for the current account", () => {
    const nftBalances = [
      mockNFTRaw(0, account.address.pkh, { balance: 1 }),
      mockNFTRaw(1, account.address.pkh, { balance: 5 }),
      mockNFTRaw(2, mockImplicitAddress(2).pkh, { balance: 100 }),
    ];
    setTokenBalancesData(queryClient, MAINNET, nftBalances);
    mergeTokensData(
      queryClient,
      MAINNET,
      nftBalances.map(b => b.token)
    );

    render(<NFTs />, { store, queryClient });

    expect(screen.getAllByTestId("nft-card")).toHaveLength(2);
  });

  describe("filtering", () => {
    const nft1 = mockNFTRaw(0, account.address.pkh, { balance: 1 });
    nft1.token.contract.address = mockContractAddress(0).pkh;
    nft1.token.metadata = { ...nft1.token.metadata, name: "NFT 1" };
    const nft2 = mockNFTRaw(1, account.address.pkh, { balance: 5 });
    nft2.token.contract.address = mockContractAddress(1).pkh;
    nft1.token.metadata = { ...nft1.token.metadata, name: "NFT 2" };

    const nftBalances = [nft1, nft2];

    beforeEach(() => {
      setTokenBalancesData(queryClient, MAINNET, nftBalances);
      mergeTokensData(
        queryClient,
        MAINNET,
        nftBalances.map(b => b.token)
      );
    });

    it("displays all NFTs by default", () => {
      render(<NFTs />, { store, queryClient });

      expect(screen.getAllByTestId("nft-card")).toHaveLength(2);
    });

    it("renders only filtered NFTs", async () => {
      const user = userEvent.setup();
      render(<NFTs />, { store, queryClient });

      await act(() => user.click(screen.getByTestId("nft-filter-trigger")));

      await act(() =>
        user.click(within(screen.getByTestId("nft-filter")).getByText(mockContractAddress(0).pkh))
      );

      expect(screen.getAllByTestId("nft-card")).toHaveLength(1);
      expect(screen.getByText("NFT 2")).toBeVisible();
    });
  });
});
