import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount, rawAccountFixture } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
  setConversionRateData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { AccountBalance } from "./AccountBalance";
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

describe("<AccountBalance />", () => {
  describe("balance", () => {
    it("renders balance", () => {
      setConversionRateData(queryClient, 2.44);
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
        }),
      ]);

      render(<AccountBalance />, { store, queryClient });

      expect(screen.getByTestId("tez-balance")).toHaveTextContent("1.234567 XTZ");
      expect(screen.getByTestId("usd-balance")).toHaveTextContent("$3.02");
    });

    it("renders only tez balance if conversion rate is not available", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
        }),
      ]);

      render(<AccountBalance />, { store, queryClient });

      expect(screen.getByTestId("tez-balance")).toHaveTextContent("1.234567 XTZ");
      expect(screen.queryByTestId("usd-balance")).not.toBeInTheDocument();
    });

    it("doesn't render balance if it's not available", () => {
      render(<AccountBalance />, { store, queryClient });

      expect(screen.getByTestId("tez-balance")).toHaveTextContent("0 XTZ");
      expect(screen.getByTestId("usd-balance")).toHaveTextContent("$0.00");
    });
  });
});
