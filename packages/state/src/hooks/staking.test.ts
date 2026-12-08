import { type QueryClient } from "@tanstack/react-query";
import { rawAccountFixture } from "@maroni/core";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import {
  useAccountPendingUnstakeRequests,
  useAccountTotalFinalizableUnstakeAmount,
  useGetAccountStakedBalance,
  useGetAccountUnstakeRequests,
  useGetFirstFinalizableCycle,
} from "./staking";
import {
  makeQueryClient,
  setAccountStatesData,
  setProtocolSettingsData,
  setUnstakeRequestsData,
} from "../queries";
import { type MaroniStore, makeStore } from "../store";
import { renderHook } from "../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

const address = mockImplicitAddress(0).pkh;

describe("stakingHooks", () => {
  describe("useGetAccountStakedBalance", () => {
    it("returns 0 for an account with no staked balance", () => {
      const {
        result: { current: balance },
      } = renderHook(() => useGetAccountStakedBalance(address), { store, queryClient });

      expect(balance).toEqual(0);
    });

    it("should return the staked balance of the account", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address,
          balance: 1000,
          stakedBalance: 123,
          unstakedBalance: 321,
          delegate: null,
        }),
      ]);

      const {
        result: { current: balance },
      } = renderHook(() => useGetAccountStakedBalance(address), { store, queryClient });

      expect(balance).toEqual(123);
    });
  });

  describe("useGetAccountUnstakeRequests", () => {
    it("returns an empty array for an account with no unstake requests info", () => {
      const {
        result: { current: balance },
      } = renderHook(() => useGetAccountUnstakeRequests(address), { store, queryClient });

      expect(balance).toEqual([]);
    });

    it("should return the unstake requests of the account", () => {
      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 1,
          amount: 123,
          staker: { address },
          status: "pending",
        },
      ]);

      const {
        result: { current: balance },
      } = renderHook(() => useGetAccountUnstakeRequests(address), { store, queryClient });

      expect(balance).toEqual([
        {
          cycle: 1,
          amount: 123,
          status: "pending",
        },
      ]);
    });
  });

  test("useGetFirstFinalizableCycle", () => {
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 16,
      consensusRightsDelay: 11,
      tz5AccountEnable: false,
    });

    const {
      result: { current: getFirstFinalizableCycle },
    } = renderHook(() => useGetFirstFinalizableCycle(), { store, queryClient });

    expect(getFirstFinalizableCycle(10)).toEqual(26);
  });

  test("useAccountPendingUnstakeRequests", () => {
    setUnstakeRequestsData(queryClient, MAINNET, [
      {
        cycle: 1,
        amount: 123,
        staker: { address },
        status: "pending",
      },
      {
        cycle: 1,
        amount: 567,
        staker: { address },
        status: "pending",
      },
      {
        cycle: 2,
        amount: 12345,
        staker: { address },
        status: "finalizable",
      },
      {
        cycle: 5,
        amount: 10,
        staker: { address },
        status: "finalized",
      },
    ]);

    const {
      result: { current: pendingUnstakeRequests },
    } = renderHook(() => useAccountPendingUnstakeRequests(address), { store, queryClient });

    expect(pendingUnstakeRequests).toEqual([
      {
        cycle: 1,
        amount: 123,
        status: "pending",
      },
      {
        cycle: 1,
        amount: 567,
        status: "pending",
      },
    ]);

    const {
      result: { current: anotherAccountPendingUnstakeRequests },
    } = renderHook(() => useAccountPendingUnstakeRequests(mockImplicitAddress(1).pkh), {
      store,
      queryClient,
    });

    expect(anotherAccountPendingUnstakeRequests).toEqual([]);
  });

  describe("useAccountTotalFinalizableUnstakeAmount", () => {
    it("returns 0 if a user doesn't have any finalizable unstakes", () => {
      const {
        result: { current: total },
      } = renderHook(() => useAccountTotalFinalizableUnstakeAmount(address), {
        store,
        queryClient,
      });

      expect(total).toEqual(BigNumber(0));
    });

    it("returns a sum of finalizable unstakes", () => {
      setUnstakeRequestsData(queryClient, MAINNET, [
        {
          cycle: 1,
          amount: 123,
          staker: { address },
          status: "pending",
        },
        {
          cycle: 1,
          amount: 567,
          staker: { address },
          status: "finalizable",
        },
        {
          cycle: 2,
          amount: 12345,
          staker: { address },
          status: "finalizable",
        },
        {
          cycle: 5,
          amount: 10,
          staker: { address },
          status: "finalized",
        },
      ]);

      const {
        result: { current: total },
      } = renderHook(() => useAccountTotalFinalizableUnstakeAmount(address), {
        store,
        queryClient,
      });

      expect(total).toEqual(BigNumber(12912));
    });
  });
});
