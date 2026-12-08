import { type QueryClient } from "@tanstack/react-query";
import { mockMnemonicAccount } from "@maroni/core";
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

import { TokensPage } from "./TokensPage";
import { render, screen } from "../../mocks/testUtils";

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
  });
});
