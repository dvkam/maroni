import { type QueryClient } from "@tanstack/react-query";
import { mockFA2TokenRaw, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
  setTokenBalancesData,
} from "@maroni/state";
import { hedgehoge, tzBtsc, uUSD } from "@maroni/test-utils";
import { DefaultNetworks, MAINNET, type Network, mockImplicitAddress } from "@maroni/tezos";

import { TOKENS_WINDOW_THRESHOLD, TokensPage } from "./TokensPage";
import { act, render, screen, within } from "../../mocks/testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, mockMnemonicAccount(0));
});

describe("<TokensView />", () => {
  describe("without tokens", () => {
    it("displays empty state message", () => {
      render(<TokensPage />, { store, queryClient });

      expect(screen.getByTestId("empty-state-message")).toBeVisible();
      expect(screen.getByText("No tokens to show")).toBeInTheDocument();
      expect(screen.getByText("All of your tokens will appear here...")).toBeInTheDocument();
    });
  });

  describe("with tokens", () => {
    const setupTokens = (network: Network) => {
      store.dispatch(networksActions.setCurrent(network));
      addTestAccount(store, mockMnemonicAccount(1));
      const tokenBalances = [
        hedgehoge(mockImplicitAddress(0)),
        hedgehoge(mockImplicitAddress(1)),
        tzBtsc(mockImplicitAddress(1)),
        uUSD(mockImplicitAddress(0)),
      ];
      setTokenBalancesData(queryClient, network, tokenBalances);
      mergeTokensData(
        queryClient,
        network,
        tokenBalances.map(tb => tb.token)
      );
    };

    it("hides empty state message", () => {
      setupTokens(MAINNET);

      render(<TokensPage />, { store, queryClient });

      expect(screen.queryByTestId("empty-state-message")).not.toBeInTheDocument();
    });

    it.each(DefaultNetworks)("shows all available tokens from all accounts on $name", network => {
      setupTokens(network);

      render(<TokensPage />, { store, queryClient });

      expect(screen.getAllByText("Hedgehoge")).toHaveLength(2);
      expect(screen.getAllByText("tzBTC")).toHaveLength(1);
      expect(screen.getAllByText("youves uUSD")).toHaveLength(1);
    });

    it("renders every row and no row positions up to the threshold", () => {
      setupTokens(MAINNET);

      render(<TokensPage />, { store, queryClient });

      const rows = screen.getAllByTestId("token-tile");
      expect(rows).toHaveLength(4);
      expect(rows[0]).not.toHaveAttribute("aria-rowindex");
    });
  });

  describe("with more tokens than the threshold", () => {
    const count = TOKENS_WINDOW_THRESHOLD + 1;
    const innerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");

    beforeEach(() => {
      store.dispatch(networksActions.setCurrent(MAINNET));
      const balances = Array.from({ length: count }, (_, index) => {
        const balance = mockFA2TokenRaw(0, mockImplicitAddress(0).pkh, { name: `Token ${index}` });
        balance.token.tokenId = String(index);
        return balance;
      });
      setTokenBalancesData(queryClient, MAINNET, balances);
      mergeTokensData(
        queryClient,
        MAINNET,
        balances.map(balance => balance.token)
      );
      // A 600px window, so the windowed table renders a known handful of rows.
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    });

    afterEach(() => {
      if (innerHeight) {
        Object.defineProperty(window, "innerHeight", innerHeight);
      }
    });

    it("renders only the rows on screen, each with its place in the table", () => {
      render(<TokensPage />, { store, queryClient });

      const rows = screen.getAllByTestId("token-tile");
      expect(rows.length).toBeGreaterThan(5);
      expect(rows.length).toBeLessThan(25);
      expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", String(count));
      rows.forEach((row, index) => {
        expect(row).toHaveAttribute("aria-rowindex", String(index + 1));
      });
    });

    it("renders the next row once focus reaches the last rendered one", () => {
      render(<TokensPage />, { store, queryClient });
      const rows = screen.getAllByTestId("token-tile");

      act(() => within(rows.at(-1)!).getByRole("button", { name: "Send" }).focus());

      expect(screen.getAllByTestId("token-tile")).toHaveLength(rows.length + 1);
      expect(screen.getAllByTestId("token-tile").at(-1)).toHaveAttribute(
        "aria-rowindex",
        String(rows.length + 1)
      );
    });
  });
});
