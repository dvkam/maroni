import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount, rawAccountFixture } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
  setUnstakeRequestsData,
} from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";

import { AccountBalanceDetails } from "./AccountBalanceDetails";
import { render, screen } from "../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
const account = mockImplicitAccount(0);
const stakerAddress = mockImplicitAddress(0).pkh;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<AccountBalanceDetails />", () => {
  describe("balance details", () => {
    it("hids 0 values", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
        }),
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.queryByTestId("total-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("staked-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("finalizable-balance")).not.toBeInTheDocument();
    });

    it("doesn't render balance if it's not available", () => {
      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.queryByTestId("total-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("staked-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("finalizable-balance")).not.toBeInTheDocument();
    });
  });

  describe("Delegation and staking", () => {
    it("renders delegation when delegate exists", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
        }),
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByText("mega_baker", { exact: false })).toBeInTheDocument();
      expect(screen.getByText("Delegation")).toBeInTheDocument();
    });

    it("no delegation status if not delegated and no staking-related balances", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          delegate: null,
        }),
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.queryByText("Delegation ended")).not.toBeInTheDocument();
      expect(screen.queryByTestId("current-baker")).not.toBeInTheDocument();
    });

    it("delegation status ended is shown if not delegated and finalizable balance", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          delegate: null,
        }),
      ]);
      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 2,
          amount: 300000,
          staker: { address: stakerAddress },
          status: "finalizable",
        },
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByText("Delegation ended")).toBeInTheDocument();
      // The error role is readable as text in every theme; the brighter red is not on white.
      expect(screen.getByText("Delegation ended")).toHaveStyle({
        color: "var(--maroni-color-error)",
      });
      expect(screen.queryByTestId("current-baker")).not.toBeInTheDocument();
    });

    it("delegation status Inactive is shown if not delegated and frozen unstaked balance", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          delegate: null,
        }),
      ]);
      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 2,
          amount: 300000,
          staker: { address: stakerAddress },
          status: "pending",
        },
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByText("Delegation ended")).toBeInTheDocument();
      expect(screen.queryByTestId("current-baker")).not.toBeInTheDocument();
    });

    it("renders staked and total balance", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
          stakedBalance: 1000000,
        }),
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByTestId("total-balance")).toHaveTextContent("1.234567 XTZ");
      expect(screen.getByTestId("staked-balance")).toHaveTextContent("Staked");
      expect(screen.getByTestId("staked-balance")).toHaveTextContent("1 XTZ");
      expect(screen.queryByTestId("frozen-unstaked-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("finalizable-balance")).not.toBeInTheDocument();
    });

    it("renders unstaked (frozen) balance when greater than 0", () => {
      const stakerAddress = mockImplicitAddress(0).pkh;
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
        }),
      ]);

      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 1,
          amount: 100000,
          staker: { address: stakerAddress },
          status: "pending",
        },
        {
          cycle: 1,
          amount: 20000,
          staker: { address: stakerAddress },
          status: "pending",
        },
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByTestId("total-balance")).toHaveTextContent("1.354567 XTZ");
      expect(screen.queryByTestId("staked-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("finalizable-balance")).not.toBeInTheDocument();
      expect(screen.getByTestId("frozen-unstaked-balance")).toHaveTextContent("Frozen unstaked");
      expect(screen.getByTestId("frozen-unstaked-balance")).toHaveTextContent("0.12 XTZ");
    });

    it("renders finalizable balance when greater than 0", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
        }),
      ]);

      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 2,
          amount: 300000,
          staker: { address: stakerAddress },
          status: "finalizable",
        },
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByTestId("total-balance")).toHaveTextContent("Total");
      expect(screen.getByTestId("total-balance")).toHaveTextContent("1.534567 XTZ");
      expect(screen.queryByTestId("staked-balance")).not.toBeInTheDocument();
      expect(screen.queryByTestId("frozen-unstaked-balance")).not.toBeInTheDocument();
      expect(screen.getByTestId("finalizable-balance")).toHaveTextContent("Finalizable");
      expect(screen.getByTestId("finalizable-balance")).toHaveTextContent("0.3 XTZ");
    });

    it("renders combination of staked, unstaked and frozen", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account.address.pkh,
          balance: 1234567,
          stakedBalance: 1000000,
        }),
      ]);

      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 1,
          amount: 10000,
          staker: { address: stakerAddress },
          status: "pending",
        },
        {
          cycle: 1,
          amount: 200000,
          staker: { address: stakerAddress },
          status: "pending",
        },
        {
          cycle: 2,
          amount: 3000000,
          staker: { address: stakerAddress },
          status: "finalizable",
        },
        {
          cycle: 5,
          amount: 40000000,
          staker: { address: stakerAddress },
          status: "finalized",
        },
      ]);

      render(<AccountBalanceDetails />, { store, queryClient });

      expect(screen.getByTestId("total-balance")).toHaveTextContent("Total");
      expect(screen.getByTestId("total-balance")).toHaveTextContent("4.444567 XTZ");
      expect(screen.getByTestId("staked-balance")).toHaveTextContent("Staked");
      expect(screen.getByTestId("staked-balance")).toHaveTextContent("1 XTZ");
      expect(screen.getByTestId("frozen-unstaked-balance")).toHaveTextContent("Frozen unstaked");
      expect(screen.getByTestId("frozen-unstaked-balance")).toHaveTextContent("0.21 XTZ");
      expect(screen.getByTestId("finalizable-balance")).toHaveTextContent("Finalizable");
      expect(screen.getByTestId("finalizable-balance")).toHaveTextContent("3 XTZ");
    });
  });
});
