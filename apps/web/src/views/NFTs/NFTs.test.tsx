import { type QueryClient } from "@tanstack/react-query";
import { waitFor, within } from "@testing-library/react";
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

import { NFTS_WINDOW_THRESHOLD, NFTs } from "./NFTs";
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

  describe("opening an NFT", () => {
    beforeEach(() => {
      const nftBalances = [0, 1].map(index =>
        mockNFTRaw(index, account.address.pkh, { balance: 1 })
      );
      setTokenBalancesData(queryClient, MAINNET, nftBalances);
      mergeTokensData(
        queryClient,
        MAINNET,
        nftBalances.map(b => b.token)
      );
    });

    it.each(["{Enter}", " "])(
      "opens the drawer with %j and gives focus back on close",
      async key => {
        const user = userEvent.setup();
        render(<NFTs />, { store, queryClient });
        const [, tile] = screen.getAllByTestId("nft-card");

        act(() => tile!.focus());
        await act(() => user.keyboard(key));

        const drawer = await screen.findByRole("dialog");
        expect(within(drawer).getByRole("button", { name: "Send" })).toBeVisible();

        await act(() => user.keyboard("{Escape}"));

        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        await waitFor(() => expect(tile).toHaveFocus());
      }
    );
  });

  describe("windowing", () => {
    const innerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");

    // One collection with `count` tokens: the mock contracts run out long before that.
    const setCollection = (count: number) => {
      const nftBalances = Array.from({ length: count }, (_, index) => {
        const balance = mockNFTRaw(0, account.address.pkh, { balance: 1 });
        return {
          ...balance,
          id: index,
          token: { ...balance.token, id: index, tokenId: String(index) },
        };
      });
      setTokenBalancesData(queryClient, MAINNET, nftBalances);
      mergeTokensData(
        queryClient,
        MAINNET,
        nftBalances.map(b => b.token)
      );
    };

    beforeEach(() => {
      // A 600px window, so a windowed grid renders a known handful of rows.
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    });

    afterEach(() => {
      if (innerHeight) {
        Object.defineProperty(window, "innerHeight", innerHeight);
      }
    });

    it("renders every tile, as a plain grid, up to the threshold", () => {
      setCollection(NFTS_WINDOW_THRESHOLD);
      render(<NFTs />, { store, queryClient });

      const tiles = screen.getAllByTestId("nft-card");
      expect(tiles).toHaveLength(NFTS_WINDOW_THRESHOLD);
      expect(screen.getByTestId("nft-grid")).not.toHaveAttribute("role");
      expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
      // Every child of the grid is a tile: no spaces, and no empty boxes filling the last row.
      expect(screen.getByTestId("nft-grid").children).toHaveLength(NFTS_WINDOW_THRESHOLD);
    });

    it("past the threshold renders only the rows on screen, each tile with its place", () => {
      const count = NFTS_WINDOW_THRESHOLD + 1;
      setCollection(count);
      render(<NFTs />, { store, queryClient });

      const grid = screen.getByRole("list", { name: "NFTs" });
      const items = within(grid).getAllByRole("listitem");
      expect(items.length).toBeGreaterThan(4);
      expect(items.length).toBeLessThan(40);
      // Whole rows of the four columns assumed before the grid is laid out.
      expect(items.length % 4).toBe(0);
      items.forEach((item, index) => {
        expect(item).toHaveAttribute("aria-posinset", String(index + 1));
        expect(item).toHaveAttribute("aria-setsize", String(count));
        expect(within(item).getByRole("button")).toHaveAttribute("data-testid", "nft-card");
      });
      // The rows below stand as one space, so the grid is as tall as all of its rows.
      const space = grid.lastElementChild;
      expect(space).toHaveAttribute("aria-hidden", "true");
      expect(space).toHaveStyle({ gridColumn: "1 / -1" });
      expect(Number.parseFloat((space as HTMLElement).style.height)).toBeGreaterThan(0);
    });

    it("renders the next row once focus reaches the last rendered tile", () => {
      setCollection(NFTS_WINDOW_THRESHOLD + 1);
      render(<NFTs />, { store, queryClient });
      const before = screen.getAllByRole("listitem");
      const last = before.at(-1)!;

      act(() => within(last).getByRole("button").focus());

      const after = screen.getAllByRole("listitem");
      expect(after).toHaveLength(before.length + 4);
      expect(after.at(-1)).toHaveAttribute("aria-posinset", String(before.length + 4));
      expect(within(last).getByRole("button")).toHaveFocus();
    });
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
