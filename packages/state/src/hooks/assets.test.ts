import { type QueryClient } from "@tanstack/react-query";
import { mockBaker, rawAccountFixture } from "@umami/core";
import { MAINNET, mockImplicitAddress } from "@umami/tezos";
import { BigNumber } from "bignumber.js";

import {
  useBakerList,
  useGetAccountDelegate,
  useIsBlockFinalised,
  useSpendableBalanceOfAllAccounts,
} from "./assets";
import {
  makeQueryClient,
  setAccountStatesData,
  setBakersData,
  setConversionRateData,
  setLatestBlockData,
} from "../queries";
import { type UmamiStore, makeStore } from "../store";
import { renderHook } from "../testUtils";

let store: UmamiStore;
let queryClient: QueryClient;
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("useBakerList", () => {
  it("should return bakers in cache", () => {
    setBakersData(queryClient, MAINNET, [mockBaker(1), mockBaker(2)]);

    const { result } = renderHook(useBakerList, { store, queryClient });

    expect(result.current).toEqual([mockBaker(1), mockBaker(2)]);
  });
});

describe("useSpendableBalanceOfAllAccounts", () => {
  it("returns null if there are no balances", () => {
    const { result } = renderHook(() => useSpendableBalanceOfAllAccounts(), { store, queryClient });

    expect(result.current).toBeNull();
  });

  it("returns total balance in both mutez and USD", () => {
    setConversionRateData(queryClient, 0.5);
    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({ address: mockImplicitAddress(0).pkh, balance: 1000000 }),
    ]);

    const { result } = renderHook(() => useSpendableBalanceOfAllAccounts(), { store, queryClient });

    expect(result.current).toEqual({ mutez: "1000000", usd: BigNumber("0.5") });
  });
});

describe("useIsBlockFinalised", () => {
  it.each([0, 1])("returns false %d block(s) away", diff => {
    setLatestBlockData(queryClient, MAINNET, { level: 10, cycle: 1 });

    const {
      result: { current: isFinalized },
    } = renderHook(() => useIsBlockFinalised(10 - diff), { store, queryClient });

    expect(isFinalized).toEqual(false);
  });

  it("returns true 2 blocks away", () => {
    setLatestBlockData(queryClient, MAINNET, { level: 10, cycle: 1 });

    const {
      result: { current: isFinalized },
    } = renderHook(() => useIsBlockFinalised(8), { store, queryClient });

    expect(isFinalized).toEqual(true);
  });

  it("returns null if current level is not available", () => {
    const {
      result: { current: isFinalized },
    } = renderHook(() => useIsBlockFinalised(8), { store, queryClient });

    expect(isFinalized).toBeNull();
  });
});

describe("useGetAccountDelegate", () => {
  it("returns undefined if the delegate is not set", () => {
    const {
      result: { current: getDelegate },
    } = renderHook(() => useGetAccountDelegate(), { store, queryClient });

    expect(getDelegate(mockImplicitAddress(0).pkh)).toBeUndefined();
  });

  it("returns account's delegate", () => {
    const address = mockImplicitAddress(0).pkh;
    const delegateAddress = mockImplicitAddress(1).pkh;
    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({ address, delegate: { address: delegateAddress } }),
    ]);
    const {
      result: { current: getDelegate },
    } = renderHook(() => useGetAccountDelegate(), { store, queryClient });

    expect(getDelegate(address)).toEqual({ address: delegateAddress });
  });
});
