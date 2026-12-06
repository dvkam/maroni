import { type QueryClient } from "@tanstack/react-query";
import { fromRawToken } from "@maroni/core";
import { hedgehoge } from "@maroni/test-utils";
import {
  DefaultNetworks,
  type Network,
  mockContractAddress,
  mockImplicitAddress,
} from "@maroni/tezos";

import { useGetToken, useGetTokenType } from "./tokens";
import { makeQueryClient, mergeTokensData } from "../queries";
import { networksActions } from "../slices";
import { type UmamiStore, makeStore } from "../store";
import { renderHook } from "../testUtils";

let store: UmamiStore;
let queryClient: QueryClient;
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("useGetToken", () => {
  describe.each(DefaultNetworks)("on $name", network => {
    beforeEach(() => store.dispatch(networksActions.setCurrent(network)));

    it("returns undefined if token is not found", () => {
      const { result: getTokenRef } = renderHook(() => useGetToken(), { store, queryClient });
      expect(getTokenRef.current(mockContractAddress(0).pkh, "0")).toBeUndefined();
    });

    it("can find a token if it exists on the network", () => {
      const tokenBalance = hedgehoge(mockImplicitAddress(0));
      mergeTokensData(queryClient, network, [tokenBalance.token]);
      const { result: getTokenRef } = renderHook(() => useGetToken(), { store, queryClient });
      expect(getTokenRef.current(tokenBalance.token.contract.address, "0")).toEqual(
        fromRawToken(tokenBalance.token)
      );
    });

    it("can't find a token even if it exists on another network", () => {
      const anotherNetwork = DefaultNetworks.find(another => another !== network) as Network;
      const tokenBalance = hedgehoge(mockImplicitAddress(0));
      mergeTokensData(queryClient, anotherNetwork, [tokenBalance.token]);

      const { result: getTokenRef } = renderHook(() => useGetToken(), { store, queryClient });
      expect(getTokenRef.current(tokenBalance.token.contract.address, "0")).toBeUndefined();
    });
  });
});

describe("useGetTokenType", () => {
  describe.each(DefaultNetworks)("on $name", network => {
    it("returns undefined if contract is not found", () => {
      const { result: getTokenRef } = renderHook(() => useGetTokenType(network), {
        store,
        queryClient,
      });
      expect(getTokenRef.current(mockContractAddress(0).pkh)).toBeUndefined();
    });

    it("can find the type of a token if it exists on the network", () => {
      const tokenBalance = hedgehoge(mockImplicitAddress(0));
      mergeTokensData(queryClient, network, [tokenBalance.token]);
      const { result: getTokenRef } = renderHook(() => useGetTokenType(network), {
        store,
        queryClient,
      });
      expect(getTokenRef.current(tokenBalance.token.contract.address)).toEqual("fa1.2");
    });

    it("can't find the token type if it exists on another network", () => {
      const anotherNetwork = DefaultNetworks.find(another => another !== network) as Network;
      const tokenBalance = hedgehoge(mockImplicitAddress(0));
      mergeTokensData(queryClient, anotherNetwork, [tokenBalance.token]);
      const { result: getTokenRef } = renderHook(() => useGetTokenType(network), {
        store,
        queryClient,
      });
      expect(getTokenRef.current(tokenBalance.token.contract.address)).toBeUndefined();
    });
  });
});
