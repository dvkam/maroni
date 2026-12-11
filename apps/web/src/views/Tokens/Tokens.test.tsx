import { type QueryClient } from "@tanstack/react-query";
import { within } from "@testing-library/react";
import { mockFA2TokenRaw, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
  setTokenBalancesData,
} from "@maroni/state";
import { GHOSTNET, MAINNET } from "@maroni/tezos";

import { TOKENS_WINDOW_THRESHOLD, Tokens } from "./Tokens";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

let store: MaroniStore;
const account = mockImplicitAccount(0);

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<Tokens />", () => {
  beforeEach(() => {
    addTestAccount(store, mockMnemonicAccount(1));
    addTestAccount(store, mockMnemonicAccount(2));
    store.dispatch(networksActions.setCurrent(MAINNET));
  });

  describe("without tokens", () => {
    it("displays an empty state", async () => {
      render(<Tokens />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });

      expect(screen.getByText("Get started with tokens")).toBeVisible();
      expect(
        screen.getByText("You need tez to take part in any activity. Buy some to get started.")
      ).toBeVisible();
      expect(screen.getByText("Buy tez now")).toBeVisible();
      expect(screen.queryByTestId("token-card")).not.toBeInTheDocument();
    });

    it("has correct mainnet Buy Tez link", async () => {
      store.dispatch(networksActions.setCurrent(MAINNET));
      render(<Tokens />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      const link = screen.getByRole("link", { name: "Buy tez now" });
      expect(link).toHaveAttribute(
        "href",
        `https://widget.wert.io/default/widget/?commodity=XTZ&address=${account.address.pkh}&network=tezos&commodity_id=xtz.simple.tezos`
      );
    });

    it("has correct ghostnet Buy Tez link", async () => {
      store.dispatch(networksActions.setCurrent(GHOSTNET));
      render(<Tokens />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      const link = screen.getByRole("link", { name: "Buy tez now" });
      expect(link).toBeVisible();
      expect(link).toHaveAttribute("href", "https://faucet.ghostnet.teztnets.com/");
    });
  });

  describe("with tokens", () => {
    let queryClient: QueryClient;
    const innerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");

    const setTokens = (count: number) => {
      const balances = Array.from({ length: count }, (_, index) => {
        const balance = mockFA2TokenRaw(0, account.address.pkh, { name: `Token ${index}` });
        balance.token.tokenId = String(index);
        return balance;
      });
      setTokenBalancesData(queryClient, MAINNET, balances);
      mergeTokensData(
        queryClient,
        MAINNET,
        balances.map(balance => balance.token)
      );
    };

    beforeEach(() => {
      queryClient = makeQueryClient();
      // A 600px window, so a windowed list renders a known handful of rows.
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    });

    afterEach(() => {
      if (innerHeight) {
        Object.defineProperty(window, "innerHeight", innerHeight);
      }
    });

    it("renders every row of a list up to the threshold", () => {
      setTokens(3);

      render(<Tokens />, { store, queryClient });

      const rows = screen.getAllByTestId("token-card");
      expect(rows).toHaveLength(3);
      expect(rows[0]).not.toHaveAttribute("aria-setsize");
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });

    it("renders only the rows on screen of a longer list, each with its place in it", () => {
      const count = TOKENS_WINDOW_THRESHOLD + 1;
      setTokens(count);

      render(<Tokens />, { store, queryClient });

      const rows = screen.getAllByTestId("token-card");
      expect(rows.length).toBeGreaterThan(3);
      expect(rows.length).toBeLessThan(15);
      expect(screen.getByRole("list")).toContainElement(rows[0]!);
      rows.forEach((row, index) => {
        expect(row).toHaveAttribute("aria-posinset", String(index + 1));
        expect(row).toHaveAttribute("aria-setsize", String(count));
      });
    });

    it("lets Tab reach the row after the last one rendered", async () => {
      const user = userEvent.setup();
      setTokens(TOKENS_WINDOW_THRESHOLD + 1);
      render(<Tokens />, { store, queryClient });
      const rendered = screen.getAllByTestId("token-card").length;
      const lastRow = screen.getAllByTestId("token-card").at(-1)!;

      act(() => within(lastRow).getByRole("button", { name: "Send" }).focus());
      await act(() => user.tab());

      expect(document.activeElement?.closest("[data-testid=token-card]")).toHaveAttribute(
        "aria-posinset",
        String(rendered + 1)
      );
    });
  });
});
